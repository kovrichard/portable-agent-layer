/**
 * When PAL looks for a rule: once the confirmed corrections of one kind, counted
 * since it last looked at that kind, reach the kind's number. The user's answers
 * to earlier drafts of the kind set the number: a no doubles it, a yes halves it.
 * A draft that lapsed unanswered starts the count again and leaves the number.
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

const decisionsOn = (rule: unknown, events: DraftEvent[]) =>
  events.filter((e) => e.type === "rule_decision" && e.rule === rule);

const answerTo = (rule: unknown, events: DraftEvent[]): Answer | undefined =>
  decisionsOn(rule, events)
    .map((e) => ANSWERS[String(e.decision)])
    .find((answer) => answer !== undefined);

function numberOf(kind: string, events: DraftEvent[]): number {
  return looksAt(kind, events)
    .flatMap((look) => answerTo(look.rule, events) ?? [])
    .reduce(nextNumber, START);
}

/** The newest look at the kind, or the lapse of one of its drafts when that came after. */
function countedSince(kind: string, events: DraftEvent[]): string {
  const looks = looksAt(kind, events);
  const lapses = looks
    .flatMap((look) => decisionsOn(look.rule, events))
    .filter((e) => e.decision === "lapsed");

  return [...looks, ...lapses].reduce((last, { ts }) => (ts > last ? ts : last), "");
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
  const since = countedSince(kind, events);

  return {
    kind,
    number: numberOf(kind, events),
    corrections: turns.filter((t) => t.ts > since && countedKind(t) === kind),
  };
}

const progress = ({ corrections, number }: DueKind) => corrections.length / number;

/** A stamp from a clock that runs ahead would be counted again after every look, or hide every correction until then. */
const stampedBy = (now: Date) => {
  const latest = now.toISOString();

  return ({ ts }: { ts: string }) => ts <= latest;
};

/** The kind furthest past its number; `turns` and `events` are oldest first. */
export function dueKind<T extends Turn>(
  turns: T[],
  events: DraftEvent[],
  now: Date = new Date()
): DueKind<T> | null {
  const made = turns.filter(stampedBy(now));
  const known = events.filter(stampedBy(now));
  const kinds = new Set(made.flatMap((turn) => countedKind(turn) ?? []));
  const [first] = [...kinds]
    .map((kind) => countOf(kind, made, known))
    .sort((a, b) => progress(b) - progress(a));

  return first && progress(first) >= 1 ? first : null;
}
