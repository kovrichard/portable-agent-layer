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

interface Option {
  label: string;
  description: string | null;
}

export interface QuestionAnswer {
  id: string;
  ts: string;
  question: string;
  header: string | null;
  /** In the order the agent offered them; a position is an index into this list. */
  options: Option[];
  recommended: string | null;
  answer: string | null;
  /** The positions of the options picked; empty for own words or no answer. */
  picked: number[];
  choice: AnswerChoice;
}

interface AskedQuestion {
  question?: unknown;
  header?: unknown;
  options?: { label?: unknown; description?: unknown }[];
  multiSelect?: unknown;
}

const textOr = (value: unknown) => (typeof value === "string" ? value : null);

const optionsOf = (asked: AskedQuestion): Option[] =>
  (asked.options ?? []).flatMap((o) =>
    typeof o?.label === "string"
      ? [{ label: o.label, description: textOr(o.description) }]
      : []
  );

/** A multi-select answer joins the picked labels with ", ". */
function pickedOf(
  labels: string[],
  answer: string | null,
  multiSelect: boolean
): number[] {
  if (answer === null) return [];
  const whole = labels.indexOf(answer);
  if (whole >= 0) return [whole];

  if (!multiSelect) return [];
  const parts = answer.split(", ").map((part) => labels.indexOf(part));

  return parts.includes(-1) ? [] : parts;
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
    const options = optionsOf(asked);
    const labels = options.map((o) => o.label);
    const recommended = labels.find((label) => RECOMMENDED.test(label)) ?? null;
    const answer = textOr(answers[asked.question]);

    return [
      {
        id: `${row.id}:${index}`,
        ts: row.ts,
        question: asked.question,
        header: textOr(asked.header),
        options,
        recommended,
        answer,
        picked: pickedOf(labels, answer, asked.multiSelect === true),
        choice: choiceOf(asked, recommended, answer),
      },
    ];
  });
}

export const questionAnswersTable: SilverTable<QuestionAnswer[], QuestionAnswer[]> = {
  name: "question-answers",
  summary:
    "Every multiple-choice question the agent asked, its options in order, the recommended one and what the user picked",
  version: 2,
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
