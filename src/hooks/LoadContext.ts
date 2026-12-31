/**
 * Hook: SessionStart — Injects dynamic context + regenerates AGENTS.md if stale.
 *
 * Static context (TELOS, setup prompt) loads natively from AGENTS.md / CLAUDE.md;
 * this hook injects only the dynamic part: progress tree, opinions, work state.
 * Which agent gets what, in which envelope, is in src/context/session-context.ts.
 */

import { buildClaudeMd, regenerateIfNeeded } from "../context/claude-md";
import { buildSystemReminder } from "../context/context";
import { logContextInjected } from "../context/context-overhead";
import {
  contextEnvelope,
  contextForSource,
  isSubagentSession,
  needsAgentsMd,
  reminderTarget,
  writeCopilotInstructions,
} from "../context/session-context";
import { getActiveAgent } from "../core/agent";
import { hookSessionId } from "../core/hook-payload";
import { logContextSnapshot, logDebug, logError } from "../core/log";
import { isPalSpawnedInference } from "../core/spawn-guard";
import { recordHookRunOnExit } from "../usage/hook-run";
import type { SessionStartPayload } from "../usage/session-events";
import { autoUpdateOnStart } from "./lib/auto-update";
import { duplicatesCursorHooks } from "./lib/cursor-shadow";
import { startBackgroundWork, startSessionWork } from "./lib/start-work";
import { readStdinJSON } from "./lib/stdin";

recordHookRunOnExit();

if (isPalSpawnedInference()) process.exit(0);

if (duplicatesCursorHooks()) process.exit(0);

const input = await readStdinJSON<SessionStartPayload>();
if (isSubagentSession(process.env, input)) {
  logDebug("LoadContext", "Subagent session — skipping context loading");
  process.exit(0);
}

try {
  if (regenerateIfNeeded()) logDebug("LoadContext", "AGENTS.md regenerated");
} catch (err) {
  logError("LoadContext:regenerate", err);
}

try {
  if (autoUpdateOnStart()) logDebug("LoadContext", "close hook silent — updating now");
} catch (err) {
  logError("LoadContext:auto-update", err);
}

startBackgroundWork();

try {
  const active = getActiveAgent();
  startSessionWork(input);
  const wanted = contextForSource(active, input?.source);
  if (wanted === "none") {
    logDebug("LoadContext", `source=${input?.source}, context already present`);
    process.exit(0);
  }

  const reminder = buildSystemReminder({
    agent: reminderTarget(active),
    sessionId: hookSessionId(input),
    lean: wanted === "lean",
  });
  if (!reminder) process.exit(0);
  logContextSnapshot(reminder);

  const envelope = contextEnvelope(
    active,
    reminder,
    needsAgentsMd(active) ? buildClaudeMd() : ""
  );
  if (!envelope) process.exit(0);

  if (envelope.file) writeCopilotInstructions(envelope.file);

  process.stdout.write(
    envelope.kind === "text" ? `${envelope.payload}\n` : envelope.payload
  );
  logContextInjected(input, reminder);
  logDebug("LoadContext", `Reminder injected: ${reminder.length} chars`);
} catch (err) {
  logError("LoadContext:reminder", err);
}
