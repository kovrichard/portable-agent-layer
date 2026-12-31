/**
 * The team this machine is in: its id, its store and the log head seen last.
 * It lives under state/, which personal sync leaves out, so each machine pins
 * the head it has itself verified.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stateDir } from "../core/paths";
import type { StoreConfig } from "../sync/account";
import type { LogHead } from "./log";

export interface TeamConfig {
  team: string;
  store: StoreConfig;
  head: LogHead;
  /** This person's member id, so reads need not unseal the identity; absent until the first sync after T11. */
  member?: string;
}

const teamFile = (home: string) => resolve(stateDir(home), "team", "team.json");

export const pendingJoinFile = (home: string) =>
  resolve(stateDir(home), "team", "pending.json");

/** True when this machine is in a team or waits for a join to be approved. */
export const teamSyncWanted = (home: string) =>
  existsSync(teamFile(home)) || existsSync(pendingJoinFile(home));

function readJson<T>(file: string): T | null {
  if (!existsSync(file)) return null;

  try {
    return JSON.parse(readFileSync(file, "utf-8")) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function readTeamConfig(home: string): TeamConfig | null {
  return readJson<TeamConfig>(teamFile(home));
}

/** A team this person is in, as their personal sync carries it: no keys, no head. */
export interface KnownTeam {
  team: string;
  name: string;
  store: StoreConfig;
}

const leftFile = (home: string) => resolve(stateDir(home), "team", "left.json");
const finishFile = (home: string) => resolve(stateDir(home), "team", "finish-join.json");

/** Remembers that this machine left, so the synced membership does not join it again. */
export const markLeft = (home: string, team: string) =>
  writeJson(leftFile(home), { team });

export const leftTeam = (home: string) =>
  readJson<{ team: string }>(leftFile(home))?.team ?? null;

/** A synced team this machine could not join alone, because the store's keys are missing. */
export const saveFinishJoin = (home: string, known: KnownTeam) =>
  writeJson(finishFile(home), known);

export const readFinishJoin = (home: string) => readJson<KnownTeam>(finishFile(home));

/** After a join on this machine, neither the left mark nor the finish hint applies. */
export function clearJoinNotes(home: string): void {
  rmSync(leftFile(home), { force: true });
  rmSync(finishFile(home), { force: true });
}

export function forgetTeamConfig(home: string): void {
  rmSync(teamFile(home), { force: true });
}

export function saveTeamConfig(home: string, config: TeamConfig): void {
  writeJson(teamFile(home), config);
}
