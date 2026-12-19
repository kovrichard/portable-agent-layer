/**
 * advise(): the running session's transcript, fitted to a budget, read by the
 * tier or model the advisor setting names for the agent. Every call, and every
 * refusal while it is off, lands in bronze as an advisor_call event.
 */

import { appendEvent, logQuietly } from "../bronze/events";
import { type AgentType, getActiveAgent } from "../core/agent";
import {
  ADVISOR_CALLER,
  type AdvisorChoice,
  advisorChoice,
} from "../inference/advisor-model";
import { inference } from "../inference/inference";
import type { InferenceOptions, InferenceResult } from "../inference/inference-types";
import type { InferenceTier } from "../inference/models";
import {
  currentSessionTranscript,
  type TranscriptLookup,
} from "../targets/session-transcript";
import { type FittedHistory, fitHistory } from "./history";
import { ADVISOR_PROMPT_VERSION, ADVISOR_SYSTEM } from "./prompt";

const ADVISOR_TIMEOUT_MS = 300_000;

export interface AdviseDeps {
  agent: AgentType;
  choice: (agent: AgentType) => AdvisorChoice;
  lookup: (agent: AgentType) => TranscriptLookup;
  infer: (opts: InferenceOptions) => Promise<InferenceResult>;
}

const defaultDeps = (): AdviseDeps => ({
  agent: getActiveAgent(),
  choice: (agent) => advisorChoice(agent),
  lookup: currentSessionTranscript,
  infer: inference,
});

export type AdviseResult =
  { advice: string; model?: string; history: FittedHistory } | { error: string };

/** A pinned model id rides on the flagship tier; modelFor swaps the id in. */
export function advisorRequest(
  history: FittedHistory,
  sessionId: string,
  tier: InferenceTier = "flagship"
): InferenceOptions {
  return {
    system: ADVISOR_SYSTEM,
    user: `<transcript>\n${history.text}\n</transcript>\n\nGive your advice for the agent's current moment.`,
    tier,
    timeout: ADVISOR_TIMEOUT_MS,
    caller: ADVISOR_CALLER,
    sessionId,
  };
}

const EMPTY_HISTORY: FittedHistory = {
  text: "",
  entries: 0,
  sentChars: 0,
  trimmedEntries: 0,
  omittedEntries: 0,
};

function offMessage(agent: AgentType): string {
  return `The advisor is off for ${agent}. Turn it on with: pal cli settings set advisor.${agent} flagship`;
}

function failureMessage(agent: AgentType, error = "no reply"): string {
  const fix = error.startsWith("unknown model id")
    ? ` Fix advisor.${agent} with pal cli settings set advisor.${agent} <tier or model id>.`
    : "";

  return `The advisor did not answer: ${error}.${fix}`;
}

function logAdvisorCall(
  sessionId: string | null,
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
  const choice = deps.choice(deps.agent);
  if ("off" in choice) {
    logAdvisorCall(null, EMPTY_HISTORY, { success: false, error: "off" });

    return { error: offMessage(deps.agent) };
  }

  const lookup = deps.lookup(deps.agent);
  if ("missing" in lookup) return { error: lookup.missing };
  const { sessionId, read } = lookup.found;
  const history = fitHistory(await read());
  if (history.entries === 0) return { error: "The session transcript is empty." };

  const tier = "tier" in choice ? choice.tier : "flagship";
  const result = await deps.infer(advisorRequest(history, sessionId, tier));
  logAdvisorCall(sessionId, history, result);

  if (!result.success || !result.output?.trim())
    return { error: failureMessage(deps.agent, result.error) };

  return { advice: result.output.trim(), model: result.model, history };
}
