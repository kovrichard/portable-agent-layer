/**
 * Starts `pal cli sync` and `pal cli team sync` in processes of their own, so no
 * agent waits on the network: at session start and end and after a ticket
 * changes always, after a turn at most every quarter hour. Each runs only where
 * it is set up; team sync also while a join request waits for approval.
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { logDebug, logError } from "../../core/log";
import { palHome, palPkg } from "../../core/paths";
import { readAccount } from "../../sync/account";
import { syncStateDir } from "../../sync/state";
import { teamSyncWanted } from "../../team/config";

const SYNC_INTERVAL_MS = 15 * 60_000;

export type SyncMoment = "start" | "turn" | "end" | "ticket";

export interface SyncTriggerDeps {
  home: string;
  now: number;
  start: (command: string[]) => void;
}

const stampFile = (home: string) => resolve(syncStateDir(home), "last-start");

function startDetached(command: string[]): void {
  spawn("bun", command, { detached: true, stdio: "ignore", windowsHide: true }).unref();
}

function turnSyncDue(home: string, now: number): boolean {
  if (!existsSync(stampFile(home))) return true;

  return now - Number(readFileSync(stampFile(home), "utf-8")) >= SYNC_INTERVAL_MS;
}

function markStarted(home: string, now: number): void {
  mkdirSync(syncStateDir(home), { recursive: true });
  writeFileSync(stampFile(home), String(now));
}

/** True when a sync was started. */
export function startSyncIfDue(
  moment: SyncMoment,
  deps: Partial<SyncTriggerDeps> = {}
): boolean {
  const home = deps.home ?? palHome();
  const now = deps.now ?? Date.now();

  try {
    const syncs = [
      readAccount(home) ? ["sync"] : null,
      teamSyncWanted(home) ? ["team", "sync"] : null,
    ].filter((sync) => sync !== null);
    if (syncs.length === 0) return false;

    if (moment === "turn" && !turnSyncDue(home, now)) return false;
    markStarted(home, now);
    const cli = resolve(palPkg(), "src", "cli", "index.ts");

    for (const sync of syncs) (deps.start ?? startDetached)([cli, "cli", ...sync]);
    logDebug("sync", `detached ${syncs.map((s) => s.join(" ")).join(", ")} at ${moment}`);

    return true;
  } catch (err) {
    logError("sync:start", err);

    return false;
  }
}
