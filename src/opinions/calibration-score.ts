/**
 * Scores a judgment against the user's calibration labels: the production
 * pipeline, Jev at 0.5, and the cascade where Jev decides alone outside a
 * middle band. Labels are drawn half flagged and half not, so every count is
 * weighted back to how often the pipeline flags a turn.
 */

import type { LoggedEvent } from "../bronze/events";
import { judgeCalls } from "../silver/judge-calls";
import {
  type Answer,
  calibrationLabels,
  type Deck,
  type DeckItem,
  deckItems,
  type Split,
  splitOf,
} from "./calibration";

const JUDGE_WINDOW_MS = 120_000;

export interface Thresholds {
  low: number;
  high: number;
}

export interface Metrics {
  precision: number;
  recall: number;
  f1: number;
}

export interface CalibrationScore {
  deck: Deck;
  split: Split;
  cases: number;
  corrections: number;
  thresholds: Thresholds;
  pipeline: Metrics;
  jev: Metrics | null;
  cascade: Metrics | null;
  jevAloneShare: number | null;
  jevAloneWrong: number;
}

export interface ScoredCase {
  truth: boolean;
  flagged: boolean;
  jev: number | null;
  weight: number;
}

function jevProbability(event: LoggedEvent): number | null {
  const answers = event.systemOneAnswers as
    | { corrected?: { noul?: unknown } }
    | undefined;
  const p = answers?.corrected?.noul;

  return typeof p === "number" && event.failure == null ? p : null;
}

/** The correction-check judge call a turn triggered: same session, the nearest one up to two minutes later. */
export function judgeCallFor(item: DeckItem, calls: LoggedEvent[]): LoggedEvent | null {
  const at = Date.parse(item.turn.ts);
  let best: LoggedEvent | null = null;

  for (const call of calls) {
    const delay = Date.parse(call.ts) - at;
    if (call.session !== item.turn.session || delay < 0 || delay > JUDGE_WINDOW_MS)
      continue;

    if (!best || delay < Date.parse(best.ts) - at) best = call;
  }

  return best;
}

export function scoredCases(
  items: DeckItem[],
  labels: Map<string, Answer>,
  calls: LoggedEvent[]
): ScoredCase[] {
  const labelled = items.filter((item) => {
    const answer = labels.get(item.key);

    return answer === "correction" || answer === "not";
  });
  const population = (flagged: boolean) =>
    items.filter((item) => item.flagged === flagged).length;
  const sample = (flagged: boolean) =>
    labelled.filter((item) => item.flagged === flagged).length;

  return labelled.map((item) => {
    const call = judgeCallFor(item, calls);

    return {
      truth: labels.get(item.key) === "correction",
      flagged: item.flagged,
      jev: call ? jevProbability(call) : null,
      weight: population(item.flagged) / sample(item.flagged),
    };
  });
}

const round = (value: number) => Math.round(value * 100) / 100;

export function metrics(cases: ScoredCase[], says: (c: ScoredCase) => boolean): Metrics {
  let truePositive = 0;
  let falsePositive = 0;
  let falseNegative = 0;

  for (const c of cases) {
    const said = says(c);

    if (said && c.truth) truePositive += c.weight;
    else if (said) falsePositive += c.weight;
    else if (c.truth) falseNegative += c.weight;
  }

  const precision = truePositive / (truePositive + falsePositive || 1);
  const recall = truePositive / (truePositive + falseNegative || 1);
  const f1 = (2 * precision * recall) / (precision + recall || 1);

  return { precision: round(precision), recall: round(recall), f1: round(f1) };
}

function jevDecidesAlone(jev: number, { low, high }: Thresholds): boolean {
  return jev < low || jev >= high;
}

export function scoreCases(
  deck: Deck,
  split: Split,
  cases: ScoredCase[],
  thresholds: Thresholds
): CalibrationScore {
  const withJev = cases.filter((c): c is ScoredCase & { jev: number } => c.jev !== null);
  const alone = withJev.filter((c) => jevDecidesAlone(c.jev, thresholds));
  const weightOf = (list: ScoredCase[]) => list.reduce((sum, c) => sum + c.weight, 0);
  const cascade = (c: ScoredCase & { jev: number }) =>
    jevDecidesAlone(c.jev, thresholds) ? c.jev >= thresholds.high : c.flagged;

  return {
    deck,
    split,
    cases: cases.length,
    corrections: cases.filter((c) => c.truth).length,
    thresholds,
    pipeline: metrics(cases, (c) => c.flagged),
    jev: withJev.length ? metrics(withJev, (c) => (c.jev ?? 0) >= 0.5) : null,
    cascade: withJev.length
      ? metrics(withJev, (c) => cascade(c as ScoredCase & { jev: number }))
      : null,
    jevAloneShare: withJev.length ? round(weightOf(alone) / weightOf(withJev)) : null,
    jevAloneWrong: alone.filter((c) => c.jev >= thresholds.high !== c.truth).length,
  };
}

export function scoreDeck(
  deck: Deck,
  split: Split,
  thresholds: Thresholds,
  now: Date = new Date()
): CalibrationScore {
  const items = deckItems(now).filter((item) => splitOf(item.key) === split);
  const calls = judgeCalls().filter((event) => event.caller === deck);

  return scoreCases(
    deck,
    split,
    scoredCases(items, calibrationLabels(deck), calls),
    thresholds
  );
}
