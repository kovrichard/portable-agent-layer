/**
 * Rule-drafter evaluation set. Every correction is invented; none comes from
 * anybody's log. Each case is what the drafter is given when a kind is due: the
 * corrections the labeller put under that kind, mistakes and mislabelled messages
 * mixed, and the rules the user has.
 */

import type { AdaptationRule } from "../../src/opinions/adaptation-rules";
import type { RequestedTurn } from "../../src/opinions/adaptation-turns";
import { HARD } from "./cases-hard";
import { LONG } from "./cases-long";
import { MIXED } from "./cases-mixed";
import { NO_MISTAKES } from "./cases-no-mistakes";
import { REPEATED } from "./cases-repeated";
import { RETIRED } from "./cases-retired";

/** request, end of the reply, the user's message, the first reader's words */
export type Correction = [string, string, string, string];

/** `questions` are the numbers, from 1, of messages that correct nothing; a rule may not cite them. */
export type Expected =
  | { rule: RegExp; questions: number[] }
  | { noRule: "not-mistakes" | "already-covered" | "nothing-shared" | "any" };

export interface DrafterCase {
  id: string;
  about: string;
  kind: string;
  corrections: Correction[];
  rules?: AdaptationRule[];
  expect: Expected;
}

export function asTurns(corrections: Correction[]): RequestedTurn[] {
  return corrections.map(([prompt, replyEnd, message, issue], n) => ({
    ts: new Date(Date.UTC(2026, 9, 1, n)).toISOString(),
    session: `s${n}`,
    reaction: "corrected",
    confirmed: true,
    prompt,
    replyEnd,
    message,
    issue,
  }));
}

export const CASES: DrafterCase[] = [
  ...REPEATED,
  ...NO_MISTAKES,
  ...MIXED,
  ...HARD,
  ...LONG,
  ...RETIRED,
];
