/** pal cli feedback — the open questions about PAL's own work, and the user's answers. */

import { ANSWERS, type Answer } from "../context/feedback-asking";
import { openQuestions, type Question } from "../context/feedback-questions";
import { type FeedbackReport, feedbackReport, ROW_BAR } from "../context/feedback-report";
import {
  findQuestion,
  passOver,
  questionNow,
  recordOutcome,
  type Via,
} from "../context/feedback-row";
import { labelSuggestion } from "../context/skill-check-report";
import { getInstalledVersion } from "../hooks/handlers/update-check";
import { decideRule } from "../opinions/adaptation-rules";
import { scopeOfRule } from "../progress/project-names";
import { group, leaf, UsageError } from "../tools/lib/command";
import { staleFileWarnings } from "./rule-standing";

type Given = Exclude<Answer, "ignored">;

const isGiven = (value: string): value is Given =>
  value !== "ignored" && (ANSWERS as readonly string[]).includes(value);

const TAKES_EFFECT: Record<Question["kind"], (subject: string, yes: boolean) => boolean> =
  {
    "skill-fix": (check, yes) => labelSuggestion(check, yes ? "right" : "wrong"),
    rule: (draft, yes) => {
      const { ok } = decideRule(draft, yes ? "approved" : "denied", scopeOfRule);

      if (ok && yes) for (const warning of staleFileWarnings()) console.error(warning);

      return ok;
    },
  };

function answer(id: string, given: string, via: Via): number {
  if (!isGiven(given)) throw new UsageError("say yes, no or later");
  const question = findQuestion(id);

  if (!question) {
    console.error(`No open question ${id}; it may be answered already.`);

    return 1;
  }

  if (
    given !== "later" &&
    !TAKES_EFFECT[question.kind](question.subject, given === "yes")
  ) {
    console.error(`The answer to ${id} could not be saved.`);

    return 1;
  }

  recordOutcome(question, given, { via, palVersion: getInstalledVersion() });
  console.log(`Saved: ${given}`);

  return 0;
}

const questionLines = ({ id, text, reasons }: Question): string =>
  [
    text,
    ...reasons.map((reason) => `  ${reason}`),
    `  pal cli feedback answer ${id} yes|no|later`,
  ].join("\n");

const printJson = (value: unknown) => console.log(JSON.stringify(value));

function formatReport({ counts, shown, answered, verdict }: FeedbackReport): string {
  const rows = counts.map(
    (c) =>
      `${c.kind}, PAL ${c.palVersion}: shown ${c.shown}, yes ${c.yes}, no ${c.no}, later ${c.later}, ignored ${c.ignored}`
  );
  const bar = `Bar, at least ${ROW_BAR.answered * 100}% answered after ${ROW_BAR.shown} shown: ${verdict}, ${answered} of ${shown}`;

  return [...rows, bar].join("\n");
}

const JSON_OPTION = {
  json: { type: "boolean", description: "Machine-readable output" },
} as const;

export const feedbackCommand = group({
  summary: "Questions about PAL's own work, and your answers",
  details:
    "PAL asks about what it suggests: a fix for a skill, a rule from your corrections. In Claude Code the newest question stands in a row above the prompt, at most one new one a day: 1 yes, 2 no, 3 later, 0 takes the answer back. Left alone for some messages (10 at first, then learned from your own clicks), it counts as ignored, comes back once on another day, and then only waits in this list. Ignored is never a no.\n\nNothing leaves this machine. pal cli settings set dynamicContext.feedbackRow false turns the row off; the list stays.",
  fallback: "list",
  commands: {
    list: leaf({
      summary: "The open questions, newest first",
      options: JSON_OPTION,
      run: ({ values }) => {
        const open = openQuestions();

        if (values.json === true) printJson(open);
        else console.log(open.map(questionLines).join("\n\n") || "No open questions.");
      },
    }),
    answer: leaf({
      summary: "Answer a question; the answer is the user's, never the agent's own",
      args: "<id> <yes|no|later>",
      options: {
        row: { type: "boolean", description: "The click came from the row" },
      },
      run: ({ positionals: [id, given], values }) =>
        answer(id, given, values.row === true ? "row" : "command"),
    }),
    now: leaf({
      summary: "What the row shows now, as JSON, for the row itself",
      options: {
        past: {
          type: "string",
          description: "First count a message sent past this question",
        },
      },
      run: ({ values }) => {
        const passed = values.past ? findQuestion(values.past) : undefined;
        if (passed) passOver(passed, getInstalledVersion());
        printJson({ question: questionNow(), open: openQuestions() });
      },
    }),
    report: leaf({
      summary: "How often the row was answered, per type and PAL version",
      options: JSON_OPTION,
      run: ({ values }) => {
        const report = feedbackReport();

        if (values.json === true) printJson(report);
        else console.log(formatReport(report));
      },
    }),
  },
});
