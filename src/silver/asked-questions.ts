import type { LoggedEvent } from "../bronze/events";
import { type QuestionAnswer, questionAnswersSince } from "./question-answers";
import { questionCallsSince } from "./question-calls";
import { measuredTurns } from "./turns";

interface CallContext {
  session: string | null;
  project: string | null;
  runtime: string | null;
  machine: string | null;
  promptWaitSec: number | null;
  outcome: string | null;
}

export interface AskedQuestion extends QuestionAnswer, CallContext {
  /** The id of the user's last prompt in the session before the question; its text is that turn's event text in bronze. */
  promptTurn: string | null;
}

/** A turn can sit in the month before the question it led to. */
const MONTH_MS = 31 * 86_400_000;

function turnsBySession(since: Date): Map<string, LoggedEvent[]> {
  const bySession = new Map<string, LoggedEvent[]>();

  for (const turn of measuredTurns(new Date(since.getTime() - MONTH_MS))) {
    if (typeof turn.session !== "string") continue;
    bySession.set(turn.session, [...(bySession.get(turn.session) ?? []), turn]);
  }

  return bySession;
}

const lastTurnBefore = (turns: LoggedEvent[] | undefined, ts: string) =>
  turns?.filter((turn) => turn.ts <= ts).at(-1)?.id ?? null;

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
  const turns = turnsBySession(since);

  return questionAnswersSince(since).map((question) => {
    const context = contextOf(calls.get(callIdOf(question.id)));
    const sessionTurns =
      context.session === null ? undefined : turns.get(context.session);

    return {
      ...question,
      ...context,
      promptTurn: lastTurnBefore(sessionTurns, question.ts),
    };
  });
}
