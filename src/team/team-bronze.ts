/**
 * Team bronze on this machine: one append-only JSONL file per writer stream,
 * the same streams the team store holds sealed. This machine writes only its
 * own stream; pulls append to the others. Nothing here is edited or deleted.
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

function parseEvent(line: string): TeamEvent | null {
  try {
    return JSON.parse(line) as TeamEvent;
  } catch {
    return null;
  }
}

function streamFiles(home: string, team: string): string[] {
  const root = resolve(teamDir(home, team), "streams");
  if (!existsSync(root)) return [];

  return readdirSync(root).flatMap((member) =>
    readdirSync(resolve(root, member))
      .filter((f) => f.endsWith(".jsonl"))
      .map((f) => resolve(root, member, f))
  );
}

/** Every team event this machine holds, oldest first; a stable sort keeps a stream's own order on ties. */
export function teamEvents(home: string, team: string): TeamEvent[] {
  return streamFiles(home, team)
    .flatMap((file) => readLines(file).map(parseEvent))
    .filter((e): e is TeamEvent => e !== null)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}
