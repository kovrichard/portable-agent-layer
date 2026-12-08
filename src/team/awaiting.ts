/**
 * The team skill versions waiting for this member's approval, as the last team
 * sync found them, so a session can say so without touching the network.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { stateDir } from "../core/paths";
import { readTeamConfig } from "./config";
import { kindCommand, type SkillKind } from "./team-skills";

export interface Awaiting {
  name: string;
  kind: SkillKind;
  version: number;
}

const awaitingFile = (home: string, team: string) =>
  resolve(stateDir(home), "team", team, "awaiting.json");

export function saveAwaiting(home: string, team: string, awaiting: Awaiting[]): void {
  mkdirSync(dirname(awaitingFile(home, team)), { recursive: true });
  writeFileSync(awaitingFile(home, team), JSON.stringify(awaiting, null, 2));
}

export function readAwaiting(home: string): Awaiting[] {
  const team = readTeamConfig(home)?.team;
  if (!team) return [];

  try {
    return JSON.parse(readFileSync(awaitingFile(home, team), "utf-8")) as Awaiting[];
  } catch {
    return [];
  }
}

const reviewCommand = (a: Awaiting) => `${kindCommand(a.kind)} review ${a.name}`;

/** The session notice, or "" when nothing waits. */
export function awaitingNotice(home: string): string {
  const awaiting = readAwaiting(home);
  if (awaiting.length === 0) return "";
  const lines = awaiting.map((a) => `- ${a.name} v${a.version}: \`${reviewCommand(a)}\``);

  return [
    "## Team skills waiting for approval",
    "Your team published new or changed skills; nothing runs until the user approves it. Tell the user once in this session; the approval is theirs to give, so never run `pal cli team skill approve` on your own.",
    ...lines,
  ].join("\n");
}
