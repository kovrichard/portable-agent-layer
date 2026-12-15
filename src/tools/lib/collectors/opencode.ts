/**
 * opencode's model calls, read off its message table into the event log:
 * session_message since opencode 2.x, message before it. The 2.x migration
 * keeps each message's id and time, so one cursor spans both. A message is
 * written while it streams, so one not yet completed stops the read until it
 * is, or until it is old enough to have been abandoned.
 */

import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { appendEvent } from "../../../bronze/events";
import { type Billing, opencodeBilling } from "../../../usage/billing";
import { readCursor, writeCursor } from "./cursors";
import { type AllowList, hasTable, selectAllowed } from "./sqlite";

const ABANDONED_MS = 60 * 60_000;
const V1_COLUMNS = ["id", "session_id", "time_created", "data"] as const;
const V2_COLUMNS = ["id", "session_id", "type", "time_created", "data"] as const;
const SESSION_COLUMNS = ["id", "directory", "time_created"] as const;

export const OPENCODE_ALLOW_LIST = {
  message: V1_COLUMNS,
  session_message: V2_COLUMNS,
  session_v2: SESSION_COLUMNS,
} satisfies AllowList;

interface MessageRow {
  id: string;
  session_id: string;
  type?: string;
  time_created: number;
  data: string;
}

interface Usage {
  cost?: number;
  agent?: string;
  finish?: string;
  time?: { created?: number; completed?: number };
  tokens?: {
    input?: number;
    output?: number;
    reasoning?: number;
    cache?: { read?: number; write?: number };
  };
}

interface V1Message extends Usage {
  role?: string;
  modelID?: string;
  providerID?: string;
  mode?: string;
  path?: { cwd?: string };
}

interface V2Message extends Usage {
  model?: { id?: string; providerID?: string };
}

interface ModelCall extends Usage {
  modelID?: string;
  providerID?: string;
  mode?: string;
  cwd: string;
}

type ModelCallOf = (row: MessageRow) => ModelCall | null;

interface Source {
  table: string;
  columns: readonly string[];
  reader: (dbPath: string) => ModelCallOf;
}

function parsed<T>(row: MessageRow): T | null {
  try {
    return JSON.parse(row.data) as T;
  } catch {
    return null;
  }
}

function v1ModelCall(row: MessageRow): ModelCall | null {
  const message = parsed<V1Message>(row);
  if (message?.role !== "assistant") return null;

  return { ...message, cwd: message.path?.cwd ?? "" };
}

function v2ModelCall(directories: Map<string, string>): ModelCallOf {
  return (row) => {
    const message = row.type === "assistant" ? parsed<V2Message>(row) : null;
    if (!message) return null;
    const { model, ...usage } = message;

    return {
      ...usage,
      modelID: model?.id,
      providerID: model?.providerID,
      cwd: directories.get(row.session_id) ?? "",
    };
  };
}

function sessionDirectories(dbPath: string): Map<string, string> {
  const sessions = selectAllowed<{ id: string; directory: string }>(
    dbPath,
    OPENCODE_ALLOW_LIST,
    "session_v2",
    ["id", "directory"],
    { orderColumn: "time_created", idColumn: "id", order: 0, id: "" }
  );

  return new Map(sessions.map((session) => [session.id, session.directory]));
}

function sourceOf(dbPath: string): Source {
  if (!hasTable(dbPath, "session_message"))
    return { table: "message", columns: V1_COLUMNS, reader: () => v1ModelCall };

  return {
    table: "session_message",
    columns: V2_COLUMNS,
    reader: (path) => v2ModelCall(sessionDirectories(path)),
  };
}

function stillStreaming(call: ModelCall, row: MessageRow, now: Date): boolean {
  return !call.time?.completed && now.getTime() - row.time_created < ABANDONED_MS;
}

function durationOf(call: ModelCall): number | undefined {
  const { created, completed } = call.time ?? {};

  return created && completed ? completed - created : undefined;
}

function emitModelCall(row: MessageRow, call: ModelCall, billing: Billing): void {
  const tokens = call.tokens ?? {};
  appendEvent(
    "model_call",
    {
      ...billing,
      model: call.modelID,
      provider: call.providerID,
      inputTokens: tokens.input,
      outputTokens: (tokens.output ?? 0) + (tokens.reasoning ?? 0),
      thinkingTokens: tokens.reasoning,
      cacheWrite5m: tokens.cache?.write,
      cacheRead: tokens.cache?.read,
      costUsd: call.cost,
      agent: call.agent,
      mode: call.mode,
      stopReason: call.finish,
      durationMs: durationOf(call),
    },
    {
      ts: new Date(row.time_created).toISOString(),
      session: row.session_id,
      runtime: "opencode",
      cwd: call.cwd,
    }
  );
}

export function collectOpencode(dbPath: string, now: Date = new Date()): number {
  if (!existsSync(dbPath)) return 0;
  const cursor = readCursor("opencode");
  const source = sourceOf(dbPath);
  const rows = selectAllowed<MessageRow>(
    dbPath,
    OPENCODE_ALLOW_LIST,
    source.table,
    source.columns,
    {
      orderColumn: "time_created",
      idColumn: "id",
      order: Number(cursor.order ?? 0),
      id: String(cursor.id ?? ""),
    }
  );
  const modelCallOf = source.reader(dbPath);
  const billingOf = opencodeBilling(resolve(dirname(dbPath), "auth.json"));
  let emitted = 0;

  for (const row of rows) {
    const call = modelCallOf(row);
    if (call && stillStreaming(call, row, now)) break;

    if (call) {
      emitModelCall(row, call, billingOf(call.providerID));
      emitted++;
    }

    cursor.order = row.time_created;
    cursor.id = row.id;
  }

  writeCursor("opencode", cursor);

  return emitted;
}
