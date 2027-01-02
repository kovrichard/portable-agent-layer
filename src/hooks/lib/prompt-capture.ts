/**
 * What every prompt hook records about the prompt itself, whichever event the
 * agent delivers it on. Each handler is independent, so one failing is logged
 * and never stops the other.
 */

import { logError } from "../../core/log";
import { labelPendingAnswers } from "../handlers/answer-label";
import { capturePalBugSignal } from "../handlers/pal-bug";
import { captureReaction } from "../handlers/reaction";
import { captureSessionName } from "../handlers/session-name";

const HANDLER_NAMES = ["reaction", "session-name", "pal-bug", "answer-label"];

export async function capturePrompt(
  prompt: string,
  sessionId: string | undefined,
  sentAt: Date,
  caller: string
): Promise<void> {
  const results = await Promise.allSettled([
    captureReaction(prompt, sessionId, sentAt),
    captureSessionName(prompt, sessionId ?? ""),
    capturePalBugSignal(prompt, sessionId),
    labelPendingAnswers(prompt, sessionId),
  ]);
  results.forEach((result, i) => {
    if (result.status === "rejected") {
      logError(`${caller}:${HANDLER_NAMES[i]}`, result.reason);
    }
  });
}
