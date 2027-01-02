/** How the questions went, per type and PAL version, without a word of any question. */

import type { LoggedEvent } from "../bronze/events";
import { feedbackEvents } from "../silver/feedback";
import type { Answer } from "./feedback-asking";

export const ROW_BAR = { shown: 30, answered: 0.2 } as const;

interface FeedbackCounts extends Record<Answer, number> {
  kind: string;
  palVersion: string;
  shown: number;
}

export interface FeedbackReport {
  counts: FeedbackCounts[];
  shown: number;
  answered: number;
  verdict: "too early" | "met" | "not met";
}

function countsOf(outcomes: LoggedEvent[]): FeedbackCounts {
  const given = (answer: Answer) => outcomes.filter((e) => e.answer === answer).length;

  return {
    kind: String(outcomes[0].kind),
    palVersion: String(outcomes[0].palVersion),
    shown: outcomes.length,
    yes: given("yes"),
    no: given("no"),
    later: given("later"),
    ignored: given("ignored"),
  };
}

function verdictOf(shown: number, answered: number): FeedbackReport["verdict"] {
  if (shown < ROW_BAR.shown) return "too early";

  return answered / shown >= ROW_BAR.answered ? "met" : "not met";
}

export function feedbackReport(now: Date = new Date()): FeedbackReport {
  const outcomes = feedbackEvents(now).filter(
    (e) => e.type === "feedback_answer" && e.place === "row"
  );
  const groups = Map.groupBy(outcomes, (e) => `${e.kind} ${e.palVersion}`);
  const counts = [...groups.values()].map(countsOf);
  const shown = outcomes.length;
  const answered = counts.reduce((sum, { yes, no }) => sum + yes + no, 0);

  return { counts, shown, answered, verdict: verdictOf(shown, answered) };
}
