/**
 * Every agent's own records, read into the event log. A collector that fails
 * is logged and skipped; the others still run. One collect at a time: two
 * would read from the same cursors and emit the same events twice.
 */

import { rmSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../../../bronze/bronze";
import { logError } from "../../../core/log";
import { paths, platform } from "../../../core/paths";
import { markCollected } from "../../../hooks/lib/collect-trigger";
import { claudeBilling, claudeConfigFile } from "../../../usage/billing";
import { opencodeDatabase } from "../agent-usage";
import { antigravityDatabase, collectAntigravity } from "./antigravity";
import { collectClaude } from "./claude";
import { collectClaudeDenials } from "./claude-denials";
import { collectCodex } from "./codex";
import { collectCopilot, copilotDatabase } from "./copilot";
import { collectMachineNames } from "./machines";
import { collectOpencode } from "./opencode";
import { pruneRawBySetting } from "./raw-retention";

const LOCK_STALE_MS = 10 * 60_000;

const COLLECTORS: Record<string, () => number | Promise<number>> = {
  claude: () =>
    collectClaude(
      resolve(platform.claudeDir(), "projects"),
      new Date(),
      claudeBilling(claudeConfigFile()),
      storeLocation("transcripts")
    ),
  "claude-denials": () =>
    collectClaudeDenials(
      resolve(platform.claudeDir(), "projects"),
      new Date(),
      storeLocation("transcripts")
    ),
  opencode: () => collectOpencode(opencodeDatabase()),
  codex: () => collectCodex(platform.codexDir()),
  copilot: () => collectCopilot(copilotDatabase(platform.copilotDir())),
  antigravity: () =>
    collectAntigravity(antigravityDatabase(platform.antigravityCliDir())),
  machines: collectMachineNames,
};

function lockPath(): string {
  return resolve(paths.state(), "collect.lock");
}

function lockIsFresh(now: number): boolean {
  try {
    return now - statSync(lockPath()).mtimeMs < LOCK_STALE_MS;
  } catch {
    return false;
  }
}

function takeLock(now: number): boolean {
  try {
    writeFileSync(lockPath(), String(process.pid), { flag: "wx" });

    return true;
  } catch {
    if (lockIsFresh(now)) return false;
    writeFileSync(lockPath(), String(process.pid));

    return true;
  }
}

async function runCollectors(): Promise<Record<string, number | "failed">> {
  const emitted: Record<string, number | "failed"> = {};

  for (const [source, collect] of Object.entries(COLLECTORS)) {
    try {
      emitted[source] = await collect();
    } catch (err) {
      logError(`collect:${source}`, err);
      emitted[source] = "failed";
    }
  }

  return emitted;
}

/** Runs right after the collectors moved their cursors, so a copy read this run counts as read. */
async function pruneRawAfterCollect(): Promise<void> {
  try {
    await pruneRawBySetting();
  } catch (err) {
    logError("collect:raw-retention", err);
  }
}

/** Null while another collect holds the lock. */
export async function collectEvents(
  now: number = Date.now()
): Promise<Record<string, number | "failed"> | null> {
  if (!takeLock(now)) return null;

  try {
    markCollected(now);
    const emitted = await runCollectors();
    await pruneRawAfterCollect();

    return emitted;
  } finally {
    rmSync(lockPath(), { force: true });
  }
}
