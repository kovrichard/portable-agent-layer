/**
 * The team skill versions waiting for this member's approval, as the last team
 * sync found them, so a session can say so without touching the network.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { stateDir } from "../core/paths";
import type { StoreConfig } from "../sync/account";
import { type KnownTeam, readFinishJoin, readTeamConfig } from "./config";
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

const placeOf = (store: StoreConfig) =>
  store.kind === "s3" ? `s3://${store.bucket}` : store.path;

/** What a person runs, themselves, to finish joining a team their personal sync names. */
export const finishJoinLine = (known: KnownTeam) =>
  `Your personal sync says you are in team ${known.name}, but this machine has no keys for ${placeOf(known.store)}. Finish joining in your own terminal: pal cli team join`;

function finishJoinNotice(home: string): string {
  const known = readFinishJoin(home);
  if (!known || readTeamConfig(home)) return "";

  return `## Team join waiting for keys\n${finishJoinLine(known)}. Tell the user once in this session; PAL asks for the keys there, hidden, so never ask for them or type them yourself.`;
}

/** The session notices: a team join waiting for keys, then skill versions waiting for approval. */
export function awaitingNotice(home: string): string {
  return [finishJoinNotice(home), approvalNotice(home)].filter(Boolean).join("\n\n");
}

function approvalNotice(home: string): string {
  const awaiting = readAwaiting(home);
  if (awaiting.length === 0) return "";
  const lines = awaiting.map((a) => `- ${a.name} v${a.version}: \`${reviewCommand(a)}\``);

  return [
    "## Team skills waiting for approval",
    "Your team published new or changed skills; nothing runs until the user approves it. Tell the user once in this session; the approval is theirs to give, so never run `pal cli team skill approve` on your own.",
    ...lines,
  ].join("\n");
}
