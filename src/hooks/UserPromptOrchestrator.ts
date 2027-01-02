/**
 * Hook: UserPromptSubmit — Single entry point for all prompt-event handling.
 * Fans out to independent handlers via Promise.allSettled.
 *
 * Handlers:
 *  - reaction: label how the message reacts to the reply before it
 *  - session-name: generate 4-word session headline on first prompt
 */

import {
  compactionWarningReminder,
  recordCompactionNear,
} from "../context/compaction-near";
import {
  enterHookWorkspace,
  type HookTurnPayload,
  hookSessionId,
} from "../core/hook-payload";
import { logDebug, logPromptSnapshot } from "../core/log";
import { isPalSpawnedInference } from "../core/spawn-guard";
import { recordHookRunOnExit } from "../usage/hook-run";
import { startHookTiming } from "../usage/hook-timing";
import { injectPromptContext } from "./handlers/inject-retrieval";
import { duplicatesCursorHooks } from "./lib/cursor-shadow";
import { capturePrompt } from "./lib/prompt-capture";
import { readStdinJSON } from "./lib/stdin";

recordHookRunOnExit();

// Recursion guard — the "prompt" inside a spawned inference is the dispatcher's
// payload, not a real user message. Skip the reaction label, session naming, etc.
if (isPalSpawnedInference()) process.exit(0);

if (duplicatesCursorHooks()) process.exit(0);

interface PromptSubmitInput extends HookTurnPayload {
  prompt: string;
  transcript_path?: string;
  cwd?: string;
}

const input = await readStdinJSON<PromptSubmitInput>();
enterHookWorkspace(input);
logDebug("UserPromptOrchestrator", `Input: ${JSON.stringify(input).slice(0, 200)}`);
const compactionVerdict = recordCompactionNear(input, Boolean(input?.prompt));

if (!input?.prompt) process.exit(0);

const timing = startHookTiming("prompt");
const sentAt = new Date();
const sessionId = hookSessionId(input);
const injected = await timing.time("inject-context", () =>
  injectPromptContext(
    input.prompt,
    sessionId,
    compactionWarningReminder(compactionVerdict)
  )
);
logPromptSnapshot(input.prompt, injected);

await timing.time("capture", () =>
  capturePrompt(input.prompt, sessionId, sentAt, "UserPromptOrchestrator")
);
timing.log(sessionId);
