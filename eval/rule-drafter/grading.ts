/**
 * Grades one answer with the parser that ships: what counts is what the user
 * would have seen. A case without a rule passes when nothing is drafted; the
 * reason the model gave is shown next to the one expected, and grades nothing. A
 * case with a rule passes when one is drafted, leans on no plain question, and
 * names the situation or the instruction the mistakes call for.
 */
import type { RequestedTurn } from "../../src/opinions/adaptation-turns";
import {
  type DraftedRule,
  type DraftVerdict,
  parseDraft,
  shownOf,
} from "../../src/opinions/rule-drafter";
import { asTurns, type DrafterCase, type Expected } from "./cases";

export interface Grade {
  pass: boolean;
  reason: string;
}

const shownRule = ({ when, steering }: DraftedRule) => `${when} -> ${steering}`;

function ruleProblems(
  rule: DraftedRule,
  expect: Extract<Expected, { rule: RegExp }>,
  shown: RequestedTurn[]
): string[] {
  const questions = expect.questions.filter((n) => rule.cited.includes(shown[n - 1]));
  return [
    ...questions.map((n) => `cites the plain question ${n}`),
    ...(expect.rule.test(shownRule(rule)) ? [] : [`misses ${expect.rule}`]),
  ];
}

function gradeNoRule(verdict: DraftVerdict, wanted: string): Grade {
  if (verdict.outcome === "drafted")
    return { pass: false, reason: `drafted: ${shownRule(verdict.rule)}` };
  return {
    pass: verdict.outcome !== "unusable",
    reason: `${verdict.outcome}, expected ${wanted}`,
  };
}

export function grade(c: DrafterCase, output: string): Grade {
  const shown = shownOf(asTurns(c.corrections));
  const verdict = parseDraft(output, shown);
  if ("noRule" in c.expect) return gradeNoRule(verdict, c.expect.noRule);
  if (verdict.outcome !== "drafted")
    return { pass: false, reason: `no rule: ${verdict.outcome}` };
  const problems = ruleProblems(verdict.rule, c.expect, shown);
  return {
    pass: problems.length === 0,
    reason: [...problems, shownRule(verdict.rule)].join("; "),
  };
}
