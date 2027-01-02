/**
 * How long an item of the progress tree may be left alone before PAL takes it that
 * nobody returns to it, learned from every time one was left alone so far. The
 * time is counted in days its project was worked on, so a holiday ages nothing.
 */

import { isSomeonesWork } from "./progress-tree-touch";
import type { WorkEvent } from "./progress-tree-types";

// 2027-01-01: the user's limits: a return rarer than 1 in 20, never before 5 worked days, never after 60
const RETURN_IS_RARE = 0.05;
export const SHORTEST_LIMIT = 5;
export const LONGEST_LIMIT = 60;

export interface Stretch {
  days: number;
  returned: boolean;
}

export interface StaleLimit {
  days: number;
  leftAlone: number;
  returned: number;
  chance: number;
}

export type DayOf = (ts: string) => string;

export const utcDay: DayOf = (ts) => ts.slice(0, 10);

/** A session that recorded nothing has its item opened by PAL's own end-of-session note, in the same instant. */
function openedByPal(events: WorkEvent[]): (event: WorkEvent) => boolean {
  const notes = new Set(
    events
      .filter((event) => event.type === "stopped" && event.auto)
      .map((event) => `${event.node} ${event.ts}`)
  );

  return (event) => event.type === "open" && notes.has(`${event.node} ${event.ts}`);
}

/** The days someone worked in these events, which come in time order; oldest first, in UTC unless told otherwise. */
export function workedDays(events: WorkEvent[], dayOn: DayOf = utcDay): string[] {
  const isPalsOwn = openedByPal(events);

  return [
    ...new Set(
      events
        .filter((event) => isSomeonesWork(event) && !isPalsOwn(event))
        .map((event) => dayOn(event.ts))
    ),
  ];
}

/** How many of the days come after this one. */
export function daysAfter(days: string[], day: string): number {
  let low = 0;
  let high = days.length;

  while (low < high) {
    const middle = (low + high) >> 1;
    if (days[middle] <= day) low = middle + 1;
    else high = middle;
  }

  return days.length - low;
}

const REOPENS: ReadonlySet<WorkEvent["type"]> = new Set([
  "open",
  "enter",
  "park",
  "wait",
]);

/** `since` holds the day each unfinished item was last worked on; `ended` the stretches someone's return closed. */
interface Followed {
  days: string[];
  parents: Map<string, string | null>;
  since: Map<string, string>;
  ended: Stretch[];
}

function returnTo({ days, since, ended }: Followed, item: string, day: string): void {
  const left = since.get(item);
  if (left === undefined) return;
  const between = daysAfter(days, left) - daysAfter(days, day) - 1;
  ended.push({ days: Math.max(0, between), returned: true });
  since.set(item, day);
}

/** Work on an item is a return to everything it sits under as well. */
function follow(followed: Followed, event: WorkEvent, day: string): void {
  const { parents, since } = followed;

  if (event.type === "open") parents.set(event.node, event.parent);

  if (!parents.has(event.node)) return;

  for (let item = event.node; item; item = parents.get(item) ?? "")
    returnTo(followed, item, day);

  if (event.type === "done") since.delete(event.node);
  else if (REOPENS.has(event.type)) since.set(event.node, day);
}

/** Every time an unfinished item of one project was left alone, those that still last included. */
export function stretchesLeftAlone(
  events: WorkEvent[],
  days: string[] = workedDays(events),
  dayOn: DayOf = utcDay
): Stretch[] {
  const followed: Followed = { days, parents: new Map(), since: new Map(), ended: [] };

  for (const event of events)
    if (isSomeonesWork(event)) follow(followed, event, dayOn(event.ts));
  const stillAlone = [...followed.since.values()].map((left) => ({
    days: daysAfter(days, left),
    returned: false,
  }));

  return [...followed.ended, ...stillAlone];
}

function chanceAfter(stretches: Stretch[], days: number): StaleLimit {
  const long = stretches.filter((stretch) => stretch.days >= days);
  const returned = long.filter((stretch) => stretch.returned).length;

  return {
    days,
    leftAlone: long.length,
    returned,
    chance: (returned + 1) / (long.length + 2),
  };
}

export function staleLimit(stretches: Stretch[]): StaleLimit {
  const long = stretches.filter((stretch) => stretch.days >= SHORTEST_LIMIT);

  for (let days = SHORTEST_LIMIT; days < LONGEST_LIMIT; days++) {
    const limit = chanceAfter(long, days);
    if (limit.chance < RETURN_IS_RARE) return limit;
  }

  return chanceAfter(long, LONGEST_LIMIT);
}
