/**
 * What the user meant when they answered one of the agent's multiple-choice
 * questions in their own words, or in their next message instead. A rule
 * decides the plain yes and no; the judge decides the rest. It only collects:
 * nothing acts on a label until a guesser built on them passes a backtest.
 */

import { appendEvent } from "../bronze/events";
import type { JudgeAnswers, JudgeQuestion, JudgeRequest } from "../inference/judgment";

const LABELS = {
  recommended:
    "agrees with the recommended option, even with a small condition or a later 'but'",
  "another-option": "picks one of the listed options other than the recommended one",
  "rejects-all": "turns down every option without picking one or proposing another",
  "asks-back": "asks a question back or says they do not understand, without deciding",
  "new-direction":
    "decides something none of the options offered, or corrects the question",
  unrelated: "talks about something else and does not answer the question",
} as const;

export type AnswerLabel = keyof typeof LABELS;

const ANSWER_LABELS = Object.keys(LABELS) as AnswerLabel[];

/** Where the words came from: the question's own answer, or the user's next message after a dismissed one. */
type AnswerSource = "answer" | "next-prompt";

export interface AnsweredQuestion {
  toolUseId: string;
  index: number;
  question: string;
  options: string[];
  recommended: string | null;
  words: string;
  source: AnswerSource;
}

const AGREE =
  /^(yes|yep|yeah|ok|okay|sure|go|go ahead|do it|sounds good|lgtm)( pls| please)?[.!]*$/;
const REJECT = /^(no|nope|nah|neither|none|none of (these|them))[.!]*$/;

/** A whole-message yes or no; anything longer goes to the judge. */
export function ruleLabel(words: string, recommended: string | null): AnswerLabel | null {
  const said = words.trim().toLowerCase();
  if (REJECT.test(said)) return "rejects-all";

  return recommended !== null && AGREE.test(said) ? "recommended" : null;
}

const LABEL_QUESTION: JudgeQuestion = {
  type: "choice",
  instructions:
    "The AI assistant asked the user a multiple-choice `question` with these `options`. The user answered in their own `words` instead of picking one. What did the user mean?",
  criteria: LABELS,
};

const LABEL_LINES = Object.entries(LABELS)
  .map(([label, meaning]) => `- ${label}: ${meaning}.`)
  .join("\n");

export const LABEL_SYSTEM = `An AI assistant asked the user a multiple-choice question; the user answered in their own words. Pick the one label that says what the user meant:
${LABEL_LINES}
A "no" that corrects a detail and then decides something is new-direction, not rejects-all.
Answer with JSON only.`;

const LABEL_SCHEMA = {
  type: "object",
  properties: { label: { enum: ANSWER_LABELS } },
  required: ["label"],
  additionalProperties: false,
} as const;

export const labelSchema = () => LABEL_SCHEMA;

const optionLines = (asked: AnsweredQuestion) =>
  asked.options.map((label, i) => `${i + 1}. ${label}`).join("\n");

function labelState(asked: AnsweredQuestion): Record<string, string> {
  return { question: asked.question, options: optionLines(asked), words: asked.words };
}

/** The user message; eval/answer-label's prompt template mirrors it with the options already numbered. */
export const labelUser = (asked: AnsweredQuestion) =>
  `<question>\n${asked.question}\n</question>\n<options>\n${optionLines(asked)}\n</options>\n<words>\n${asked.words}\n</words>`;

export const asAnswerLabel = (value: unknown): AnswerLabel | null =>
  ANSWER_LABELS.includes(value as AnswerLabel) ? (value as AnswerLabel) : null;

export function parseAnswerLabel(output: string | null | undefined): AnswerLabel | null {
  try {
    return asAnswerLabel((JSON.parse(output ?? "") as { label?: unknown })?.label);
  } catch {
    return null;
  }
}

function labelAnswers(output: string): JudgeAnswers | null {
  const label = parseAnswerLabel(output);

  return label ? { label: { choice: label } } : null;
}

export function answerLabelJudgment(
  asked: AnsweredQuestion,
  sessionId?: string
): JudgeRequest {
  return {
    caller: "answer-label",
    state: labelState(asked),
    questions: { label: LABEL_QUESTION },
    sessionId,
    fallback: {
      request: {
        system: LABEL_SYSTEM,
        user: labelUser(asked),
        maxTokens: 50,
        timeout: 90_000,
        jsonSchema: LABEL_SCHEMA,
        caller: "answer-label",
        sessionId,
      },
      parse: labelAnswers,
    },
  };
}

export function recordAnswerLabel(
  asked: AnsweredQuestion,
  label: AnswerLabel,
  by: "rule" | "judge",
  session: string | null
): void {
  appendEvent(
    "answer_labelled",
    { toolUseId: asked.toolUseId, index: asked.index, label, by, source: asked.source },
    { session }
  );
}
