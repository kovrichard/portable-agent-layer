/**
 * advise(): the running session's transcript, fitted to a budget, read by the
 * flagship tier with the advisor prompt. Every call lands in bronze as an
 * advisor_call event with the advice as its text.
 */

import { appendEvent, logQuietly } from "../bronze/events";
import { type AgentType, getActiveAgent } from "../core/agent";
import { inference } from "../inference/inference";
import type { InferenceOptions, InferenceResult } from "../inference/inference-types";
import {
  currentSessionTranscript,
  type TranscriptLookup,
} from "../targets/session-transcript";
import { type FittedHistory, fitHistory } from "./history";
import { ADVISOR_PROMPT_VERSION, ADVISOR_SYSTEM } from "./prompt";

const ADVISOR_TIMEOUT_MS = 300_000;

export interface AdviseDeps {
  agent: AgentType;
  lookup: (agent: AgentType) => TranscriptLookup;
  infer: (opts: InferenceOptions) => Promise<InferenceResult>;
}

const defaultDeps = (): AdviseDeps => ({
  agent: getActiveAgent(),
  lookup: currentSessionTranscript,
  infer: inference,
});

export type AdviseResult =
  { advice: string; model?: string; history: FittedHistory } | { error: string };

export function advisorRequest(
  history: FittedHistory,
  sessionId: string
): InferenceOptions {
  return {
    system: ADVISOR_SYSTEM,
    user: `<transcript>\n${history.text}\n</transcript>\n\nGive your advice for the agent's current moment.`,
    tier: "flagship",
    timeout: ADVISOR_TIMEOUT_MS,
    caller: "advisor",
    sessionId,
  };
}

function logAdvisorCall(
  sessionId: string,
  history: FittedHistory,
  result: InferenceResult
): void {
  const advice = result.success ? (result.output ?? "") : "";
  logQuietly("advisor_call", () =>
    appendEvent(
      "advisor_call",
      {
        promptVersion: ADVISOR_PROMPT_VERSION,
        model: result.model ?? null,
        entries: history.entries,
        sentChars: history.sentChars,
        trimmedEntries: history.trimmedEntries,
        omittedEntries: history.omittedEntries,
        adviceChars: advice.length,
        failure: advice ? null : (result.error ?? "no-reply"),
      },
      { session: sessionId, content: { advice } }
    )
  );
}

export async function advise(deps: AdviseDeps = defaultDeps()): Promise<AdviseResult> {
  const lookup = deps.lookup(deps.agent);
  if ("missing" in lookup) return { error: lookup.missing };
  const { sessionId, read } = lookup.found;
  const history = fitHistory(await read());
  if (history.entries === 0) return { error: "The session transcript is empty." };

  const result = await deps.infer(advisorRequest(history, sessionId));
  logAdvisorCall(sessionId, history, result);

  if (!result.success || !result.output?.trim())
    return { error: `The advisor did not answer: ${result.error ?? "no reply"}` };

  return { advice: result.output.trim(), model: result.model, history };
}
