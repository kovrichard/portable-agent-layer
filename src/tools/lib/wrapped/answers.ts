import type { QuestionAnswer } from "../../../silver/question-answers";
import type { Tally } from "./year";

const LABELS: [QuestionAnswer["choice"], string][] = [
  ["recommended", "the recommended one"],
  ["other-option", "another option"],
  ["custom", "your own words"],
];

/** How the user answered the questions that offered a recommended option; empty when none did. */
export function wrappedAnswers(questions: QuestionAnswer[]): Tally[] {
  const answers = LABELS.map(([choice, name]) => ({
    name,
    count: questions.filter((q) => q.choice === choice).length,
  }));

  return answers.some((a) => a.count > 0) ? answers : [];
}
