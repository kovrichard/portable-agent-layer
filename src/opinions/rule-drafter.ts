/**
 * The rule drafter: one call that reads the newest corrections of one kind, next
 * to the rules the user has, and either drafts the one instruction that would have
 * prevented most of them or says why there is none.
 */

import type { AdaptationRule } from "./adaptation-rules";
import type { RequestedTurn } from "./adaptation-turns";
import { kindMeaning } from "./correction-kind";

const SHOWN_MAX = 20;
const TEXT_MAX = 500;
const EVIDENCE_MAX = 5;
const EVIDENCE_MESSAGE_MAX = 200;

const NO_RULE = ["not-mistakes", "already-covered", "nothing-shared"] as const;

const DRAFTER_SYSTEM_PROMPT = `You read corrections a user gave an AI assistant and decide whether one standing rule would have spared the user most of them.

You get corrections that a quick first reader sorted under one kind of mistake, numbered, oldest first. Each has the user's request when it is known, the end of the assistant's reply, the user's message about that reply, and what the first reader thought was wrong. Then the user's rules: in force, refused, or retired, which means the user had the rule and ended it.

The first reader is often wrong. Many of these messages correct nothing: the user asks a plain question, wants to know more, adds a new wish, or steers taste in creative work (a colour, a tone, a layout). Judge each message yourself. It points at a mistake only when the reply did something the assistant should have known not to do.

Then give one answer:
- not-mistakes: at least half of the messages correct no mistake.
- already-covered: they are mistakes, and a rule in the list would have prevented most of them had the assistant followed it, even if it is worded differently. A refused rule counts as well: the user does not want to be asked again. A retired rule counts only when yours would say the same in other words; it did not work out, so a clearly different instruction for the same mistakes is a rule.
- nothing-shared: they are mistakes, but no single instruction would have prevented more than half of the corrections shown. Sharing a kind or a topic is not enough. Advice that fits any mistake, such as "be careful", "check your work" or "read the request", is not an instruction.
- rule: one concrete instruction would have prevented more than half of the corrections shown, and already-covered does not apply.

No rule is a good answer. A needless rule costs the user a decision, and an accepted one steers every session from then on.

For rule, fill in:
- when: the situation in one sentence, general enough to fit the next time, without names or details from these corrections.
- steering: the instruction to the assistant, imperative, at most two sentences, about something that can be seen in the reply or in the work.
- cites: the number of every correction the instruction would have prevented, and of no other.

For any other answer leave when and steering empty and cites [].

reason: one sentence on why you gave this answer.`;

const DRAFTER_SCHEMA = {
  type: "object",
  properties: {
    reason: { type: "string" },
    answer: { enum: ["rule", ...NO_RULE] },
    when: { type: "string" },
    steering: { type: "string" },
    cites: { type: "array", items: { type: "integer" } },
  },
  required: ["reason", "answer", "when", "steering", "cites"],
  additionalProperties: false,
} as const;

/** The newest ones, as many as one call is shown. */
export const shownOf = (corrections: RequestedTurn[]): RequestedTurn[] =>
  corrections.slice(-SHOWN_MAX);

function correctionBlock(correction: RequestedTurn, index: number): string {
  const { prompt, replyEnd, message, issue } = correction;
  const request = prompt ? [`<request>${prompt.slice(0, TEXT_MAX)}</request>`] : [];

  return [
    `<correction n="${index + 1}">`,
    ...request,
    `<reply_end>${replyEnd.slice(-TEXT_MAX)}</reply_end>`,
    `<user_message>${message.slice(0, TEXT_MAX)}</user_message>`,
    `<first_reader>${issue}</first_reader>`,
    "</correction>",
  ].join("\n");
}

const STANDING: Partial<Record<AdaptationRule["status"], string>> = {
  approved: "in force",
  denied: "refused",
  retired: "retired",
};

/** A draft that lapsed or was set aside says nothing about what the user wants. */
const ruleLines = (rules: AdaptationRule[]): string[] =>
  rules.flatMap(({ status, when, steering }) =>
    STANDING[status] ? [`- ${STANDING[status]}: ${when}: ${steering}`] : []
  );

const rulesBlock = (rules: AdaptationRule[]): string =>
  `The user's rules:\n${ruleLines(rules).join("\n") || "none"}`;

export function drafterRequest(
  kind: string,
  shown: RequestedTurn[],
  rules: AdaptationRule[],
  sessionId?: string
) {
  return {
    system: DRAFTER_SYSTEM_PROMPT,
    user: [
      `Kind of mistake: ${kind}: ${kindMeaning(kind)}.`,
      ...shown.map(correctionBlock),
      rulesBlock(rules),
    ].join("\n\n"),
    tier: "medium" as const,
    maxTokens: 800,
    timeout: 120_000,
    jsonSchema: DRAFTER_SCHEMA,
    caller: "rule-drafter",
    sessionId,
  };
}

export interface DraftedRule {
  when: string;
  steering: string;
  cited: RequestedTurn[];
}

export type DraftVerdict =
  | { outcome: "drafted"; rule: DraftedRule }
  | { outcome: (typeof NO_RULE)[number] | "unusable" };

function parsed(output: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(output);

    return typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function citedOf(cites: unknown, shown: RequestedTurn[]): RequestedTurn[] {
  return Array.isArray(cites)
    ? shown.filter((_, index) => cites.includes(index + 1))
    : [];
}

/** A rule that leaves most of the corrections standing is no answer to them, whatever the model says. */
function draftedRule(
  answer: Record<string, unknown>,
  shown: RequestedTurn[]
): DraftVerdict {
  const when = text(answer.when);
  const steering = text(answer.steering);
  if (!when || !steering) return { outcome: "unusable" };
  const cited = citedOf(answer.cites, shown);

  return cited.length * 2 > shown.length
    ? { outcome: "drafted", rule: { when, steering, cited } }
    : { outcome: "nothing-shared" };
}

export function parseDraft(output: string, shown: RequestedTurn[]): DraftVerdict {
  const answer = parsed(output);
  if (answer?.answer === "rule") return draftedRule(answer, shown);
  const outcome = NO_RULE.find((reason) => reason === answer?.answer);

  return { outcome: outcome ?? "unusable" };
}

/** The newest ones cited; the draft says how many there were. */
export function evidenceOf(cited: RequestedTurn[]): string[] {
  return cited
    .slice(-EVIDENCE_MAX)
    .map(({ issue, message }) => `${issue}: ${message.slice(0, EVIDENCE_MESSAGE_MAX)}`);
}
