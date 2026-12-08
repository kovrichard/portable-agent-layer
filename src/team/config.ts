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
}

const teamFile = (home: string) => resolve(stateDir(home), "team", "team.json");

export const pendingJoinFile = (home: string) =>
  resolve(stateDir(home), "team", "pending.json");

/** True when this machine is in a team or waits for a join to be approved. */
export const teamSyncWanted = (home: string) =>
  existsSync(teamFile(home)) || existsSync(pendingJoinFile(home));

export function readTeamConfig(home: string): TeamConfig | null {
  if (!existsSync(teamFile(home))) return null;

  try {
    return JSON.parse(readFileSync(teamFile(home), "utf-8")) as TeamConfig;
  } catch {
    return null;
  }
}

export function forgetTeamConfig(home: string): void {
  rmSync(teamFile(home), { force: true });
}

export function saveTeamConfig(home: string, config: TeamConfig): void {
  mkdirSync(resolve(stateDir(home), "team"), { recursive: true });
  writeFileSync(teamFile(home), `${JSON.stringify(config, null, 2)}\n`);
}
