/**
 * Team bronze on this machine: one append-only JSONL file per writer stream,
 * the same streams the team store holds sealed, and the signed membership log.
 * Nothing here is edited or deleted.
 */

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { appendEvent } from "../bronze/events";
import { loadMachine } from "../core/machine";
import { LogError, type TeamLog } from "./log";
import { secretsIn } from "./secret-scan";

export interface TeamEvent {
  id: string;
  ts: string;
  type: string;
  member: string;
  stream: string;
  fields: Record<string, unknown>;
  content?: Record<string, unknown>;
}

export class TeamPublishError extends Error {}

const teamDir = (home: string, team: string) =>
  resolve(home, "records", "bronze", "team", team);

export const streamFile = (home: string, team: string, member: string, stream: string) =>
  resolve(teamDir(home, team), "streams", member, `${stream}.jsonl`);

/** This machine's stream id in one team: derived, so the machine's own id never leaves it. */
export function streamId(home: string, team: string): string {
  return new Bun.CryptoHasher("sha256")
    .update(`pal-team-stream|${team}|${loadMachine(home).id}`)
    .digest("hex")
    .slice(0, 32);
}

export function readLines(file: string): string[] {
  if (!existsSync(file)) return [];

  return readFileSync(file, "utf-8").split("\n").filter(Boolean);
}

export function appendLines(file: string, lines: string[]): void {
  if (lines.length === 0) return;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${lines.join("\n")}\n`);
}

/**
 * Records an event for the team in this machine's stream; it leaves at the next
 * team sync. A credential in it refuses the whole event, and the refusal is audited.
 */
export function appendTeamEvent(
  home: string,
  where: { team: string; member: string },
  type: string,
  fields: Record<string, unknown>,
  content?: Record<string, unknown>
): TeamEvent {
  const found = secretsIn(JSON.stringify({ fields, content }));
  if (found.length > 0) {
    appendEvent("team_blocked", { team: where.team, eventType: type, kinds: found });
    throw new TeamPublishError(
      `Not shared with the team: it holds a ${found.join(", ")}`
    );
  }

  const stream = streamId(home, where.team);
  const event: TeamEvent = {
    id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    type,
    member: where.member,
    stream,
    fields,
    ...(content ? { content } : {}),
  };
  appendLines(streamFile(home, where.team, where.member, stream), [
    JSON.stringify(event),
  ]);

  return event;
}

interface LogRow {
  id: string;
  ts: string;
  type: "team_log_entry";
  n: number;
  raw: string;
}

export const logFile = (home: string, team: string) =>
  resolve(teamDir(home, team), "log.jsonl");

function rawOf(line: string): string {
  try {
    return (JSON.parse(line) as LogRow).raw;
  } catch {
    throw new LogError("tampered", "team bronze holds a line that is no log entry");
  }
}

/** Every membership log entry team bronze holds, in log order, exactly as signed. */
export const recordedEntries = (home: string, team: string): string[] =>
  readLines(logFile(home, team)).map(rawOf);

/**
 * Keeps every entry of a verified log that team bronze lacks, whoever wrote it.
 * Entries already kept must be the log's own first entries, or nothing is added.
 */
export function recordLog(home: string, log: TeamLog): void {
  const file = logFile(home, log.team);
  const held = recordedEntries(home, log.team);
  if (held.some((raw, n) => log.raw[n] !== raw))
    throw new LogError("fork", "team bronze holds a different log than the team store");

  appendLines(
    file,
    log.raw.slice(held.length).map((raw, i) => {
      const n = held.length + i;
      const row: LogRow = {
        id: `log-${n}`,
        ts: log.entries[n].ts,
        type: "team_log_entry",
        n,
        raw,
      };

      return JSON.stringify(row);
    })
  );
}

interface StreamFile {
  member: string;
  stream: string;
  file: string;
}

/** Every stream this machine holds for the team. */
function teamStreams(home: string, team: string): StreamFile[] {
  const root = resolve(teamDir(home, team), "streams");
  if (!existsSync(root)) return [];

  return readdirSync(root)
    .sort()
    .flatMap((member) =>
      readdirSync(resolve(root, member))
        .filter((f) => f.endsWith(".jsonl"))
        .sort()
        .map((f) => ({
          member,
          stream: f.slice(0, -".jsonl".length),
          file: resolve(root, member, f),
        }))
    );
}

/** How many lines of each of a member's streams this machine holds. */
export function streamLengths(
  home: string,
  team: string,
  member: string
): Record<string, number> {
  return Object.fromEntries(
    teamStreams(home, team)
      .filter((s) => s.member === member)
      .map((s) => [s.stream, readLines(s.file).length])
  );
}

function parseEvent(line: string): TeamEvent | null {
  try {
    return JSON.parse(line) as TeamEvent;
  } catch {
    return null;
  }
}

/** A team event and its line number in its own stream, which a demotion snapshot counts in. */
export type HeldEvent = TeamEvent & { line: number };

export const RETRACTED = "retracted";

/** The events their own author retracted, as `member:id`: someone else's retraction hides nothing. */
export function retractedKeys(events: Pick<TeamEvent, "type" | "member" | "fields">[]) {
  return new Set(
    events
      .filter((e) => e.type === RETRACTED && typeof e.fields?.event === "string")
      .map((e) => `${e.member}:${e.fields.event}`)
  );
}

/**
 * Every team event this machine holds, of the given types or all, oldest first;
 * a stable sort keeps a stream's own order on ties. An event its author
 * retracted is left out; the line stays in bronze.
 */
export function teamEvents(home: string, team: string, types?: string[]): HeldEvent[] {
  const held = teamStreams(home, team).flatMap(({ file }) =>
    readLines(file).flatMap((text, line) => {
      const event = parseEvent(text);

      return event ? [{ ...event, line }] : [];
    })
  );
  const hidden = retractedKeys(held);

  return held
    .filter((e) => !types || types.includes(e.type))
    .filter((e) => !hidden.has(`${e.member}:${e.id}`))
    .sort((a, b) => a.ts.localeCompare(b.ts));
}
