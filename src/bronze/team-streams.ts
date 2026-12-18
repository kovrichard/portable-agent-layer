/**
 * Where team bronze lives on this machine: one append-only JSONL file per
 * writer stream, `records/bronze/team/<team>/streams/<member>/<stream>.jsonl`,
 * which types a stream holds, and which events their authors retracted.
 */

import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { BronzeMonth } from "./events";

export const RETRACTED = "retracted";

/** Every type a team stream holds: membership and skill records, retractions, and the shareable personal types. */
export const MEMBER_NAMED = "member_named";

export const TEAM_EVENT_TYPES = [
  MEMBER_NAMED,
  "invite_created",
  "join_approved",
  "skill_published",
  "skill_unpublished",
  RETRACTED,
  "ticket",
  "decision",
  "project",
] as const;

export type TeamEventType = (typeof TEAM_EVENT_TYPES)[number];

export interface StreamFile {
  member: string;
  stream: string;
  file: string;
}

const teamsRoot = (home: string) => resolve(home, "records", "bronze", "team");

export const teamDir = (home: string, team: string) => resolve(teamsRoot(home), team);

/** Every stream this machine holds for the team. */
export function teamStreams(home: string, team: string): StreamFile[] {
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

/** Every writer stream of every team this machine is in, as silver parts named `team.<team>.<member>.<stream>`. */
export function teamStreamParts(home: string): BronzeMonth[] {
  if (!existsSync(teamsRoot(home))) return [];

  return readdirSync(teamsRoot(home))
    .sort()
    .flatMap((team) =>
      teamStreams(home, team).map(({ member, stream, file }) => ({
        month: `team.${team}.${member}.${stream}`,
        file,
      }))
    );
}

export const teamOfPart = (part: string): string => part.split(".")[1] ?? "";

interface Retracting {
  type: string;
  member: string;
  fields?: Record<string, unknown>;
}

/** The events their own author retracted, as `member:id`: someone else's retraction hides nothing. */
export function retractedKeys(events: Retracting[]): Set<string> {
  return new Set(
    events
      .filter((e) => e.type === RETRACTED && typeof e.fields?.event === "string")
      .map((e) => `${e.member}:${e.fields?.event}`)
  );
}
