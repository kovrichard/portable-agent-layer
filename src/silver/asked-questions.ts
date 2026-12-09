import type { LoggedEvent } from "../bronze/events";
import { type QuestionAnswer, questionAnswersSince } from "./question-answers";
import { questionCallsSince } from "./question-calls";

interface CallContext {
  session: string | null;
  project: string | null;
  runtime: string | null;
  machine: string | null;
  promptWaitSec: number | null;
  outcome: string | null;
}

export interface AskedQuestion extends QuestionAnswer, CallContext {}

/** A question's id is its call's event id and its place in the call. */
export const callIdOf = (questionId: string) =>
  questionId.slice(0, questionId.lastIndexOf(":"));

const textOr = (value: unknown) => (typeof value === "string" ? value : null);

function contextOf(call: LoggedEvent | undefined): CallContext {
  return {
    session: textOr(call?.session),
    project: textOr(call?.project),
    runtime: textOr(call?.runtime),
    machine: textOr(call?.machine),
    promptWaitSec: typeof call?.promptWaitSec === "number" ? call.promptWaitSec : null,
    outcome: textOr(call?.outcome),
  };
}

/** Every question at or after `since` with where and how it was asked, oldest first: what an answer guesser learns from. */
export function askedQuestionsSince(since: Date): AskedQuestion[] {
  const calls = new Map(questionCallsSince(since).map((call) => [call.id, call]));

  return questionAnswersSince(since).map((question) => ({
    ...question,
    ...contextOf(calls.get(callIdOf(question.id))),
  }));
}
