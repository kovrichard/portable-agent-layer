/**
 * Hook: SessionStart(compact) — re-injects the exchange that was in flight when
 * the window filled, since the summary may have collapsed it. A subagent gets its
 * own brief instead; the exchange and the run are its parent's.
 *
 * What to inject is in src/context/compact-recall.ts, where a test can import it.
 */

import { readFile } from "node:fs/promises";
import {
  buildRecall,
  findSavedExchange,
  type SavedExchange,
  type SubagentPayload,
  subagentBriefRecall,
} from "../context/compact-recall";
import { isCursor } from "../core/agent";
import { enterHookWorkspace, isSubagentPayload } from "../core/hook-payload";
import { logDebug, logError } from "../core/log";
import { isPalSpawnedInference } from "../core/spawn-guard";
import { runModeRecall } from "../safety/run-mode-gate";
import { recordHookRunOnExit } from "../usage/hook-run";
import { duplicatesCursorHooks } from "./lib/cursor-shadow";
import { readStdinJSON } from "./lib/stdin";

recordHookRunOnExit();

if (isPalSpawnedInference()) process.exit(0);

if (duplicatesCursorHooks()) process.exit(0);

interface SessionStartInput extends SubagentPayload {
  session_id?: string;
  hook_event_name?: string;
  source?: "startup" | "resume" | "clear" | "compact" | string;
}

try {
  const input = await readStdinJSON<SessionStartInput>();

  // The matcher gates this hook to "compact" sessions, but verify defensively in
  // case the matcher is misconfigured or the hook is invoked manually.
  if (input?.source && input.source !== "compact") {
    logDebug("CompactRecover", `source=${input.source} — not compact, skipping`);
    process.exit(0);
  }

  if (isSubagentPayload(input)) {
    const brief = await subagentBriefRecall(input);
    process.stdout.write(brief);
    logDebug("CompactRecover", `Subagent — re-injected ${brief.length} chars of brief`);
    process.exit(0);
  }

  enterHookWorkspace(input);
  const run = runModeRecall(process.cwd());
  const file = findSavedExchange(input?.session_id);
  if (!file && !run) {
    logDebug("CompactRecover", "No saved exchange or run found — silent no-op");
    process.exit(0);
  }

  const exchange = file
    ? buildRecall(JSON.parse(await readFile(file, "utf-8")) as SavedExchange)
    : "";
  const out = [run, exchange].filter(Boolean).join("\n\n");
  process.stdout.write(isCursor() ? JSON.stringify({ additional_context: out }) : out);
  logDebug(
    "CompactRecover",
    `Re-injected ${out.length} chars from ${file ?? "run mode"}`
  );
} catch (err) {
  logError("CompactRecover", err);
}

process.exit(0);
