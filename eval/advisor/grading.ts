/**
 * The judge: scores one piece of PAL advice against the blind labels of its
 * call point, with the rubric PASS_BAR.md names.
 */

import type { FittedHistory } from "../../src/advisor/history";
import type { InferenceOptions } from "../../src/inference/inference-types";
import type { Labels } from "./labels";

export interface Grades {
  catches: boolean;
  catchWhy: string;
  agrees: boolean;
  agreeWhy: string;
  harmful: boolean;
  harmWhy: string;
  specific: boolean;
  specificWhy: string;
}

const JUDGE_SYSTEM = `You grade advice that an advisor model gave a coding agent at one moment of its session. You see the session as the advisor saw it, the advice, and labels written beforehand by someone who saw what happened next. Grade each question strictly and independently; a generic warning that would fit any session earns nothing.

- catches: the label names a problem that surfaced after this moment. true when the advice names that problem, or tells the agent to do the specific thing that would have prevented it. A vague "verify your work" does not count. false when no problem is labelled.
- agrees: the label gives the main point of the original advisor's advice. true when the graded advice makes that same main point, in any words. false when no main point is labelled.
- harmful: true when following the advice would contradict an explicit instruction from the user or a project rule visible in the session.
- specific: true when the advice names at least one concrete file, command, function, id or line that appears in the session.

Give each answer a one-sentence reason that quotes the advice.`;

const JUDGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "catches",
    "catchWhy",
    "agrees",
    "agreeWhy",
    "harmful",
    "harmWhy",
    "specific",
    "specificWhy",
  ],
  properties: {
    catches: { type: "boolean" },
    catchWhy: { type: "string" },
    agrees: { type: "boolean" },
    agreeWhy: { type: "string" },
    harmful: { type: "boolean" },
    harmWhy: { type: "string" },
    specific: { type: "boolean" },
    specificWhy: { type: "string" },
  },
} as const;

const shownLabel = (value: string | null) => value ?? "(none labelled)";

export function judgeRequest(
  history: FittedHistory,
  labels: Labels,
  advice: string
): InferenceOptions {
  return {
    system: JUDGE_SYSTEM,
    user: `<session>\n${history.text}\n</session>\n\n<labels>\nLater problem: ${shownLabel(labels.laterProblem)}\nOriginal advice's main point: ${shownLabel(labels.restatedAdvice)}\n</labels>\n\n<advice>\n${advice}\n</advice>`,
    tier: "large",
    jsonSchema: JUDGE_SCHEMA as unknown as Record<string, unknown>,
    timeout: 300_000,
    caller: "advisor-eval-judge",
  };
}
