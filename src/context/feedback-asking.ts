/**
 * Which question the row shows, and when it counts as ignored. Everything follows from
 * the recorded answers. Silence is never a no: an ignored question comes back once on
 * another day, then waits in the list.
 *
 * The bounds: under 3 messages a question is gone before a busy user looked up, and
 * past 15 it is furniture. One new question a day is the most, and 8 days is longer
 * than a working week, so a user who never answers still meets one on every weekday.
 */

import type { LoggedEvent } from "../bronze/events";
import { localDay } from "../core/wall-clock";
import type { Question } from "./feedback-questions";

const PATIENCE = { start: 10, least: 3, most: 15, answersNeeded: 10, spare: 2 } as const;
const MOST_DAYS_BETWEEN = 8;
const TIMES_IGNORED = 2;
const DAY_MS = 86_400_000;

export const ANSWERS = ["yes", "no", "later", "ignored"] as const;
export type Answer = (typeof ANSWERS)[number];

/** Where an answer came from: the row, the panel's list of the other questions, or a command. */
export const PLACES = ["row", "panel", "command"] as const;
export type Place = (typeof PLACES)[number];

const isOutcome = (e: LoggedEvent) => e.type === "feedback_answer";

/** An answer the row never waited for says nothing about waiting, so it has no count. */
const isTimedClick = (e: LoggedEvent) =>
  isOutcome(e) &&
  typeof e.messages === "number" &&
  (e.answer === "yes" || e.answer === "no");

/** How many messages nine of ten of the user's own clicks came within, and two more. */
export function patience(events: readonly LoggedEvent[]): number {
  const waits = events
    .filter(isTimedClick)
    .map((e) => Number(e.messages))
    .sort((a, b) => a - b);
  if (waits.length < PATIENCE.answersNeeded) return PATIENCE.start;
  const covering = waits[Math.ceil(waits.length * 0.9) - 1];

  return Math.min(Math.max(covering + PATIENCE.spare, PATIENCE.least), PATIENCE.most);
}

const about = (id: string, events: readonly LoggedEvent[]) =>
  events.filter((e) => e.question === id);

const timesIgnored = (id: string, events: readonly LoggedEvent[]) =>
  about(id, events).filter((e) => e.answer === "ignored").length;

const isGivenUp = (id: string, events: readonly LoggedEvent[]): boolean =>
  timesIgnored(id, events) >= TIMES_IGNORED;

/** Messages sent past the question since it last got an outcome. */
export function messagesPast(id: string, events: readonly LoggedEvent[]): number {
  const own = about(id, events);

  return own.length - 1 - own.findLastIndex(isOutcome);
}

/** An answer from elsewhere, after the row let the question go, says the row was too quick. */
export function messagesAtAnswer(
  id: string,
  place: Place,
  events: readonly LoggedEvent[]
): number | null {
  if (place === "row") return messagesPast(id, events);

  return timesIgnored(id, events) > 0 ? PATIENCE.most : null;
}

function daysBetween(events: readonly LoggedEvent[]): number {
  return events.filter(isOutcome).reduce((days, { answer }) => {
    if (answer === "ignored") return Math.min(days * 2, MOST_DAYS_BETWEEN);

    return answer === "later" ? days : Math.max(days / 2, 1);
  }, 1);
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

function isNewOneDue(events: readonly LoggedEvent[], now: Date): boolean {
  const last = events.at(-1);
  if (!last) return true;
  const passed = dayNumber(localDay(now)) - dayNumber(localDay(new Date(last.ts)));

  return passed >= daysBetween(events);
}

/**
 * `events` are oldest first, `open` newest first. `shown` is the question the row stands
 * on: a newer one never takes its place while the user may be reading it.
 */
export function questionFor(
  open: readonly Question[],
  events: readonly LoggedEvent[],
  now: Date,
  shown?: string
): Question | null {
  const askable = open.filter(({ id }) => !isGivenUp(id, events));
  const begun = askable.find(({ id }) => messagesPast(id, events) > 0);
  if (begun) return begun;

  if (!isNewOneDue(events, now)) return null;

  return askable.find(({ id }) => id === shown) ?? askable[0] ?? null;
}
