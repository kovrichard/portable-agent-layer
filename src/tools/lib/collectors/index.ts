/**
 * Every agent's own records, read into the event log. A collector that fails
 * is logged and skipped; the others still run. One collect at a time: two
 * would read from the same cursors and emit the same events twice.
 */

import { resolve } from "node:path";
import { storeLocation } from "../../../bronze/bronze";
import { logError } from "../../../core/log";
import { platform } from "../../../core/paths";
import { whileAlone } from "../../../core/run-lock";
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

async function collectNow(now: number): Promise<Record<string, number | "failed">> {
  markCollected(now);
  const emitted = await runCollectors();
  await pruneRawAfterCollect();

  return emitted;
}

/** Null while another collect holds the lock. */
export const collectEvents = (now: number = Date.now()) =>
  whileAlone("collect.lock", () => collectNow(now), now);
