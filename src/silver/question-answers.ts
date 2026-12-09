import type { LoggedEvent } from "../bronze/events";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

type AnswerChoice =
  | "recommended"
  | "other-option"
  | "custom"
  | "no-recommendation"
  | "multi-select"
  | "dismissed";

export interface QuestionAnswer {
  id: string;
  ts: string;
  question: string;
  recommended: string | null;
  answer: string | null;
  choice: AnswerChoice;
}

interface AskedQuestion {
  question?: unknown;
  options?: { label?: unknown }[];
  multiSelect?: unknown;
}

const RECOMMENDED = /\(recommended\)/i;

const labelsOf = (asked: AskedQuestion): string[] =>
  (asked.options ?? [])
    .map((o) => o?.label)
    .filter((l): l is string => typeof l === "string");

function choiceOf(
  asked: AskedQuestion,
  recommended: string | null,
  answer: string | null
): AnswerChoice {
  if (answer === null) return "dismissed";

  if (asked.multiSelect === true) return "multi-select";

  if (recommended === null) return "no-recommendation";

  if (answer === recommended) return "recommended";

  return labelsOf(asked).includes(answer) ? "other-option" : "custom";
}

/** One row per question of an AskUserQuestion call, with how the user answered it. */
function answersOf(row: LoggedEvent): QuestionAnswer[] {
  if (row.tool !== "AskUserQuestion") return [];
  const input = (row.input ?? {}) as { questions?: AskedQuestion[]; answers?: unknown };
  const answers = (input.answers ?? {}) as Record<string, unknown>;

  return (input.questions ?? []).flatMap((asked, index) => {
    if (typeof asked?.question !== "string") return [];
    const recommended = labelsOf(asked).find((label) => RECOMMENDED.test(label)) ?? null;
    const given = answers[asked.question];
    const answer = typeof given === "string" ? given : null;

    return [
      {
        id: `${row.id}:${index}`,
        ts: row.ts,
        question: asked.question,
        recommended,
        answer,
        choice: choiceOf(asked, recommended, answer),
      },
    ];
  });
}

export const questionAnswersTable: SilverTable<QuestionAnswer[], QuestionAnswer[]> = {
  name: "question-answers",
  summary:
    "Every multiple-choice question the agent asked, its recommended option and what the user picked",
  version: 1,
  window: "all",
  source: "event-text",
  types: ["tool_call"],
  fromMonth: (rows) => firstPerId(rows.flatMap(answersOf)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

/** Every question asked at or after `since`, oldest first. */
export function questionAnswersSince(since: Date): QuestionAnswer[] {
  const from = since.toISOString();

  return readSilver(questionAnswersTable, undefined, since).filter((q) => q.ts >= from);
}
