import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import {
  questionAnswersSince,
  questionAnswersTable,
} from "../src/silver/question-answers";
import { verifySilver } from "../src/silver/silver";
import { wrappedAnswers } from "../src/tools/lib/wrapped/answers";
import { answersLines } from "../src/tools/lib/wrapped/render";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const SINCE = new Date("2026-11-01T00:00:00.000Z");
const OPTIONS = [{ label: "Ship it (Recommended)" }, { label: "Wait" }];
const DESCRIBED = [
  { label: "Ship it (Recommended)", description: "today" },
  { label: "Wait" },
];

function ask(
  id: string,
  ts: string,
  questions: Asked[],
  answers?: Record<string, string>,
  tool = "AskUserQuestion"
) {
  appendEvent(
    "tool_call",
    { tool },
    { id, ts, content: { tool, input: { questions, ...(answers && { answers }) } } }
  );
}

type Asked = {
  question: string;
  header?: string;
  options: { label: string; description?: string }[];
  multiSelect?: boolean;
};

const one = (
  question: string,
  answer?: string,
  options = OPTIONS
): [Asked[], Record<string, string> | undefined] => [
  [{ question, options }],
  answer === undefined ? undefined : { [question]: answer },
];

describe("question answers", () => {
  test("each answer is the recommended option, another option, own text or none", () => {
    ask("a", "2026-11-02T10:00:00.000Z", ...one("Q1", "Ship it (Recommended)"));
    ask("b", "2026-11-02T11:00:00.000Z", ...one("Q2", "Wait"));
    ask("c", "2026-11-02T12:00:00.000Z", ...one("Q3", "yes, but tomorrow"));
    ask("d", "2026-11-02T13:00:00.000Z", ...one("Q4"));
    ask(
      "e",
      "2026-11-02T14:00:00.000Z",
      ...one("Q5", "A", [{ label: "A" }, { label: "B" }])
    );

    expect(questionAnswersSince(SINCE).map((q) => [q.question, q.choice])).toEqual([
      ["Q1", "recommended"],
      ["Q2", "other-option"],
      ["Q3", "custom"],
      ["Q4", "dismissed"],
      ["Q5", "no-recommendation"],
    ]);
  });

  test("a call with two questions gives two rows; multi-select and other tools are kept apart", () => {
    ask(
      "a",
      "2026-11-02T10:00:00.000Z",
      [
        { question: "Q1", header: "Release", options: DESCRIBED },
        { question: "Q2", options: OPTIONS, multiSelect: true },
      ],
      { Q1: "Wait", Q2: "Ship it (Recommended), Wait" }
    );
    ask("b", "2026-11-02T11:00:00.000Z", ...one("Q3", "Wait"), "Bash");

    expect(questionAnswersSince(SINCE)).toEqual([
      {
        id: "a:0",
        ts: "2026-11-02T10:00:00.000Z",
        question: "Q1",
        header: "Release",
        options: [
          { label: "Ship it (Recommended)", description: "today" },
          { label: "Wait", description: null },
        ],
        recommended: "Ship it (Recommended)",
        answer: "Wait",
        picked: [1],
        choice: "other-option",
      },
      {
        id: "a:1",
        ts: "2026-11-02T10:00:00.000Z",
        question: "Q2",
        header: null,
        options: [
          { label: "Ship it (Recommended)", description: null },
          { label: "Wait", description: null },
        ],
        recommended: "Ship it (Recommended)",
        answer: "Ship it (Recommended), Wait",
        picked: [0, 1],
        choice: "multi-select",
      },
    ]);
  });

  test("own words, no answer, or a multi-select part that is no option pick no position", () => {
    ask(
      "a",
      "2026-11-02T10:00:00.000Z",
      [
        { question: "Q1", options: OPTIONS },
        { question: "Q2", options: OPTIONS },
        { question: "Q3", options: OPTIONS, multiSelect: true },
      ],
      { Q1: "my way", Q3: "Wait, something else" }
    );
    ask(
      "b",
      "2026-11-02T11:00:00.000Z",
      [
        { question: "Q4", options: OPTIONS },
        { question: "Q5", options: OPTIONS, multiSelect: true },
      ],
      { Q4: "Ship it (Recommended), Wait" }
    );

    expect(questionAnswersSince(SINCE).map((q) => q.picked)).toEqual([
      [],
      [],
      [],
      [],
      [],
    ]);
  });

  test("an option without a label is left out", () => {
    ask("a", "2026-11-02T10:00:00.000Z", [
      {
        question: "Q1",
        options: [{ label: "A" }, { description: "no label" }, null] as Asked["options"],
      },
    ]);

    expect(questionAnswersSince(SINCE)[0].options).toEqual([
      { label: "A", description: null },
    ]);
  });

  test("an answer written after a read joins the kept month, which matches a full rebuild", () => {
    ask("a", "2026-11-02T10:00:00.000Z", ...one("Q1", "Wait"));
    questionAnswersSince(SINCE);
    ask("b", "2026-11-03T10:00:00.000Z", ...one("Q2", "Wait"));

    expect(questionAnswersSince(SINCE).map((q) => q.id)).toEqual(["a:0", "b:0"]);
    expect(verifySilver(questionAnswersTable)).toEqual([
      { month: "2026-11", matches: true },
    ]);
  });
});

describe("your answers in Wrapped", () => {
  test("count the recommended one, another option and own words; nothing else", () => {
    ask("a", "2026-11-02T10:00:00.000Z", ...one("Q1", "Ship it (Recommended)"));
    ask("b", "2026-11-02T10:30:00.000Z", ...one("Q2", "Ship it (Recommended)"));
    ask("c", "2026-11-02T11:00:00.000Z", ...one("Q3", "Wait"));
    ask("d", "2026-11-02T12:00:00.000Z", ...one("Q4", "own words"));
    ask("e", "2026-11-02T13:00:00.000Z", ...one("Q5"));
    ask("f", "2026-11-02T14:00:00.000Z", ...one("Q6", "A", [{ label: "A" }]));

    expect(answersLines(wrappedAnswers(questionAnswersSince(SINCE)))).toEqual([
      "\n  Your answers\n",
      "    the recommended one  50%  (2 of 4)",
      "    another option       25%  (1 of 4)",
      "    your own words       25%  (1 of 4)",
    ]);
  });

  test("a year with no question that recommended an option says none", () => {
    ask("a", "2026-11-02T10:00:00.000Z", ...one("Q1", "A", [{ label: "A" }]));
    const answers = wrappedAnswers(questionAnswersSince(SINCE));

    expect(answers).toEqual([]);
    expect(answersLines(answers)).toEqual([
      "\n  Your answers\n",
      "    questions            none",
    ]);
  });
});
