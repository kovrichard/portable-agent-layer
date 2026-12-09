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

const turnsBySession = (since: Date) =>
  Map.groupBy(
    measuredTurns(new Date(since.getTime() - MONTH_MS)),
    (turn) => turn.session
  );

const lastTurnBefore = (turns: LoggedEvent[] | undefined, ts: string) =>
  turns?.filter((turn) => turn.ts <= ts).at(-1)?.id ?? null;

/** A question's id is its call's event id and its place in the call. */
export const callIdOf = (questionId: string) =>
  questionId.slice(0, questionId.lastIndexOf(":"));

const NO_CALL: CallContext = {
  session: null,
  project: null,
  runtime: null,
  machine: null,
  promptWaitSec: null,
  outcome: null,
};

/** The call's own fields; question-calls kept only these. */
function contextOf(call: LoggedEvent | undefined): CallContext {
  if (!call) return NO_CALL;
  const field = (name: keyof CallContext) => call[name] ?? null;

  return {
    session: field("session") as string | null,
    project: field("project") as string | null,
    runtime: field("runtime") as string | null,
    machine: field("machine") as string | null,
    promptWaitSec: field("promptWaitSec") as number | null,
    outcome: field("outcome") as string | null,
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
