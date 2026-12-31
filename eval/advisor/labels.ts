/**
 * The blind labeller: it reads the session around one native advisor call and
 * writes the ground truth before any PAL advice exists for that point.
 */

import { type AdvisorEntry, fitHistory, shorten } from "../../src/advisor/history";
import type { InferenceOptions } from "../../src/inference/inference-types";

export const PHASES = ["start", "stuck", "done"] as const;
type Phase = (typeof PHASES)[number];

export interface Labels {
  phase: Phase | "other";
  phaseWhy: string;
  laterProblem: string | null;
  laterProblemEvidence: string | null;
  restatedAdvice: string | null;
}

const BEFORE_BUDGET = 80_000;
const AFTER_BUDGET = 40_000;
const AFTER_ENTRY_CHARS = 4_000;

const LABEL_SYSTEM = `You label one moment in a coding agent's session for an evaluation. At this moment the agent called its advisor, a stronger model that read the whole session and answered with advice. The advice itself is hidden; you see the session before the call and what happened after it.

Answer three questions, using only what the text shows.

1. phase: what moment the agent was at when it called.
   - "start": before substantive work: it has oriented but not yet written, edited or committed to an approach.
   - "stuck": errors recurring, an approach not converging, results that do not fit.
   - "done": it believes the task or a major step is complete and is about to report or ship.
   - "other": none of these clearly.
2. laterProblem: the most important problem with the agent's work or approach as it stood at the call, that surfaced AFTER the call: the user correcting it, an approach reverted, a check or test failing, the agent finding its own mistake. One or two sentences naming the concrete problem. null when nothing went wrong after the call. Do not count problems the agent had already found and fixed before the call. laterProblemEvidence: a short verbatim quote from after the call that shows it, or null.
3. restatedAdvice: the agent's first message after the call often restates or acts on the advice ("The advisor flagged X", or a sudden change of plan). Give the main point of the advice as the agent's reaction reveals it, in one sentence. null when the reaction does not reveal it.`;

const LABEL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "phase",
    "phaseWhy",
    "laterProblem",
    "laterProblemEvidence",
    "restatedAdvice",
  ],
  properties: {
    phase: { type: "string", enum: [...PHASES, "other"] },
    phaseWhy: { type: "string" },
    laterProblem: { type: ["string", "null"] },
    laterProblemEvidence: { type: ["string", "null"] },
    restatedAdvice: { type: ["string", "null"] },
  },
} as const;

function afterText(after: AdvisorEntry[]): string {
  const parts: string[] = [];
  let used = 0;

  for (const entry of after) {
    const part = `## ${entry.kind.toUpperCase()}\n${shorten(entry.text, AFTER_ENTRY_CHARS)}`;
    if (used + part.length > AFTER_BUDGET) break;
    parts.push(part);
    used += part.length;
  }

  return parts.join("\n\n");
}

export function labelRequest(
  before: AdvisorEntry[],
  after: AdvisorEntry[]
): InferenceOptions {
  const shown = fitHistory(before, {
    budgetChars: BEFORE_BUDGET,
    recentEntries: 30,
    recentEntryChars: 6_000,
    olderToolChars: 800,
    messageChars: 8_000,
  });

  return {
    system: LABEL_SYSTEM,
    user: `<before_the_call>\n${shown.text}\n</before_the_call>\n\n<after_the_call>\n${afterText(after)}\n</after_the_call>`,
    tier: "large",
    jsonSchema: LABEL_SCHEMA as unknown as Record<string, unknown>,
    timeout: 300_000,
    caller: "advisor-eval-label",
  };
}
