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
import { appendEvent, type BronzeMonth } from "../bronze/events";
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

export interface LogRow {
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

/**
 * Keeps every entry of a verified log that team bronze lacks, whoever wrote it.
 * Entries already kept must be the log's own first entries, or nothing is added.
 */
export function recordLog(home: string, log: TeamLog): void {
  const file = logFile(home, log.team);
  const held = readLines(file).map(rawOf);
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

/** Every stream this machine holds for the team, keyed `<member>/<stream>`, as silver reads bronze months. */
export function teamStreams(home: string, team: string): BronzeMonth[] {
  const root = resolve(teamDir(home, team), "streams");
  if (!existsSync(root)) return [];

  return readdirSync(root)
    .sort()
    .flatMap((member) =>
      readdirSync(resolve(root, member))
        .filter((f) => f.endsWith(".jsonl"))
        .sort()
        .map((f) => ({
          month: `${member}/${f.slice(0, -".jsonl".length)}`,
          file: resolve(root, member, f),
        }))
    );
}
