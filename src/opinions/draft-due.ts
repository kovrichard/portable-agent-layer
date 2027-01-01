/**
 * When PAL looks for a rule: once the confirmed corrections of one kind, counted
 * since it last looked at that kind, reach the kind's number. The user's answers
 * to earlier drafts of the kind set the number: a no doubles it, a yes halves it.
 *
 * The bounds follow from what one look can tell, not from how often anybody
 * corrects. About half of the labelled corrections are plain questions or taste,
 * so 20 hold about ten real mistakes, and 20 is what one call is shown. Below 10
 * "most of them" may be two or three real ones, which is chance. 160 is three
 * noes in a row: nearly silent, and a single yes still brings the kind back.
 */

import type { LoggedEvent } from "../bronze/events";
import type { Turn } from "./adaptation-turns";
import { hasCurrentKind } from "./correction-kind";

const START = 20;
const FLOOR = 10;
const CEILING = 160;

/** A `rule_draft` or a `rule_decision`. */
export type DraftEvent = Pick<LoggedEvent, "ts" | "type"> & Record<string, unknown>;

type Answer = "yes" | "no";

const ANSWERS: Record<string, Answer | undefined> = {
  approved: "yes",
  opinion: "yes",
  denied: "no",
};

export interface DueKind<T extends Turn = Turn> {
  kind: string;
  number: number;
  /** Every correction counted, oldest first. */
  corrections: T[];
}

function nextNumber(number: number, answer: Answer): number {
  return answer === "no" ? Math.min(number * 2, CEILING) : Math.max(number / 2, FLOOR);
}

const looksAt = (kind: string, events: DraftEvent[]) =>
  events.filter((e) => e.type === "rule_draft" && e.kind === kind);

function answerTo(rule: unknown, events: DraftEvent[]): Answer | undefined {
  return events
    .filter((e) => e.type === "rule_decision" && e.rule === rule)
    .map((e) => ANSWERS[String(e.decision)])
    .find((answer) => answer !== undefined);
}

function numberOf(kind: string, events: DraftEvent[]): number {
  return looksAt(kind, events)
    .flatMap((look) => answerTo(look.rule, events) ?? [])
    .reduce(nextNumber, START);
}

function countedKind(turn: Turn): string | null {
  if (turn.confirmed !== true || !hasCurrentKind(turn)) return null;
  const { kind } = turn.correctionKind;

  return kind === "other" ? null : kind;
}

function countOf<T extends Turn>(
  kind: string,
  turns: T[],
  events: DraftEvent[]
): DueKind<T> {
  const since = looksAt(kind, events).at(-1)?.ts ?? "";

  return {
    kind,
    number: numberOf(kind, events),
    corrections: turns.filter((t) => t.ts > since && countedKind(t) === kind),
  };
}

const progress = ({ corrections, number }: DueKind) => corrections.length / number;

/** The kind furthest past its number; `turns` and `events` are oldest first. */
export function dueKind<T extends Turn>(
  turns: T[],
  events: DraftEvent[]
): DueKind<T> | null {
  const kinds = new Set(turns.flatMap((turn) => countedKind(turn) ?? []));
  const [first] = [...kinds]
    .map((kind) => countOf(kind, turns, events))
    .sort((a, b) => progress(b) - progress(a));

  return first && progress(first) >= 1 ? first : null;
}
