/** What the feedback row does: the question it shows, a message sent past it, an answer. */

import { appendEvent, type LoggedEvent } from "../bronze/events";
import { isEnabled } from "../core/settings";
import { noteDraftShown } from "../opinions/draft-shown";
import { feedbackEvents } from "../silver/feedback";
import {
  type Answer,
  messagesAtAnswer,
  messagesPast,
  type Place,
  patience,
  questionFor,
} from "./feedback-asking";
import { openQuestions, type Question, ruleQuestionId } from "./feedback-questions";

const ROW_KNOWN_DAYS = 30;
const DAY_MS = 86_400_000;

/** `shown` is the id of the question the row stands on now, if any. */
export const questionNow = (shown?: string, now: Date = new Date()): Question | null =>
  isEnabled("feedbackRow")
    ? questionFor(openQuestions(now), feedbackEvents(now), now, shown)
    : null;

export const findQuestion = (id: string): Question | undefined =>
  openQuestions().find((question) => question.id === id);

interface Given {
  answer: Answer;
  place: Place;
  palVersion: string;
}

export function recordOutcome(
  { id, kind, subject }: Question,
  { answer, place, palVersion }: Given,
  events: readonly LoggedEvent[] = feedbackEvents()
): void {
  if (kind === "rule" && answer === "later") noteDraftShown(subject);

  appendEvent("feedback_answer", {
    question: id,
    kind,
    answer,
    messages: messagesAtAnswer(id, place, events),
    place,
    palVersion,
  });
}

/**
 * The user sent a message and left the question alone; one too many makes it ignored.
 * A session may still stand on a question another one got an outcome for: that counts nothing.
 */
export function passOver(id: string, palVersion: string): void {
  const question = questionNow(id);
  if (question?.id !== id) return;

  appendEvent("feedback_seen", { question: id, kind: question.kind });

  if (question.kind === "rule") noteDraftShown(question.subject);
  const events = feedbackEvents();

  if (messagesPast(id, events) >= patience(events))
    recordOutcome(question, { answer: "ignored", place: "row", palVersion }, events);
}

/** True when the row, known to work here, asks about this draft right now, so the agent need not. */
export function rowAsksAbout(draft: string, now: Date): boolean {
  const since = new Date(now.getTime() - ROW_KNOWN_DAYS * DAY_MS).toISOString();
  const isKnown = feedbackEvents(now).some(
    (e) => e.ts >= since && (e.type === "feedback_seen" || e.place === "row")
  );

  return isKnown && questionNow(undefined, now)?.id === ruleQuestionId(draft);
}
