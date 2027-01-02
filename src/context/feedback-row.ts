/** What the feedback row does: the question it shows, a message sent past it, an answer. */

import { appendEvent, type LoggedEvent } from "../bronze/events";
import { isEnabled } from "../core/settings";
import { feedbackEvents } from "../silver/feedback";
import { noteDraftShown } from "./draft-reminders";
import {
  type Answer,
  messagesAtAnswer,
  messagesPast,
  patience,
  questionFor,
} from "./feedback-asking";
import { openQuestions, type Question } from "./feedback-questions";

export type Via = "row" | "command";

export const questionNow = (now: Date = new Date()): Question | null =>
  isEnabled("feedbackRow")
    ? questionFor(openQuestions(now), feedbackEvents(now), now)
    : null;

export const findQuestion = (id: string): Question | undefined =>
  openQuestions().find((question) => question.id === id);

export function recordOutcome(
  { id, kind }: Question,
  answer: Answer,
  { via, palVersion }: { via: Via; palVersion: string },
  events: readonly LoggedEvent[] = feedbackEvents()
): void {
  const messages = messagesAtAnswer(id, events);
  appendEvent("feedback_answer", {
    question: id,
    kind,
    answer,
    messages,
    via,
    palVersion,
  });
}

/** The user sent a message and left the question alone; one too many makes it ignored. */
export function passOver(question: Question, palVersion: string): void {
  const { id, kind } = question;
  appendEvent("feedback_seen", { question: id, kind });

  if (kind === "rule") noteDraftShown(question.subject);
  const events = feedbackEvents();

  if (messagesPast(id, events) >= patience(events))
    recordOutcome(question, "ignored", { via: "row", palVersion }, events);
}
