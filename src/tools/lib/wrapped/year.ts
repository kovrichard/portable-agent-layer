import type { EventType } from "../../../bronze/event-fields";
import type { LoggedEvent } from "../../../bronze/events";
import { localDay } from "../../../core/wall-clock";
import { type ModelCallHour, modelCallHours } from "../../../silver/model-calls";
import {
  type QuestionAnswer,
  questionAnswersSince,
} from "../../../silver/question-answers";
import { type TurnCalls, turnCalls } from "../../../silver/turn-costs";
import { wrappedEvents } from "../../../silver/wrapped-events";
import { hourStart } from "../silver-usage";

export function dayOf(event: LoggedEvent): string {
  return localDay(new Date(event.ts));
}

const DAY_MS = 86_400_000;

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function ofType(events: LoggedEvent[], type: EventType): LoggedEvent[] {
  return events.filter((e) => e.type === type);
}

export interface Tally {
  name: string;
  count: number;
}

/** Most frequent first, ties by name. */
export function tally<T>(items: T[], nameOf: (item: T) => string): Tally[] {
  const counts = new Map<string, number>();

  for (const item of items) {
    const name = nameOf(item);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function numberOf(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

const WIDEST_UTC_OFFSET_MS = 14 * 3_600_000;

function inYearInEveryTimezone(year: number): (ts: string) => boolean {
  const from = new Date(Date.UTC(year, 0, 1) + WIDEST_UTC_OFFSET_MS).toISOString();
  const to = new Date(Date.UTC(year + 1, 0, 1) - WIDEST_UTC_OFFSET_MS).toISOString();

  return (ts) => ts >= from && ts < to;
}

/** A moment in the year in UTC's widest offsets, or on a local day of it. */
function inYear(year: number): (ts: string) => boolean {
  const surelyInYear = inYearInEveryTimezone(year);

  return (ts) => surelyInYear(ts) || localDay(new Date(ts)).startsWith(`${year}-`);
}

/** The year's events, model calls by the hour, turns and questions asked, each from its own silver table. */
export interface WrappedYear {
  events: LoggedEvent[];
  hours: ModelCallHour[];
  turns: TurnCalls[];
  questions: QuestionAnswer[];
}

export function yearOf(year: number): WrappedYear {
  const isIn = inYear(year);
  const lastDayBefore = new Date(Date.UTC(year - 1, 11, 31));

  return {
    events: wrappedEvents(lastDayBefore).filter((e) => isIn(e.ts)),
    hours: modelCallHours().filter((h) => isIn(hourStart(h.hour))),
    turns: turnCalls().filter((t) => isIn(t.ts)),
    questions: questionAnswersSince(lastDayBefore).filter((q) => isIn(q.ts)),
  };
}

/** The year on one machine; commits stay, since every machine reads the same repos, and so do questions, which name no machine. */
export const onlyMachine = (year: WrappedYear, machine: string): WrappedYear => ({
  events: year.events.filter((e) => e.type === "commit" || e.machine === machine),
  hours: year.hours.filter((h) => h.machine === machine),
  turns: year.turns.filter((t) => t.machine === machine),
  questions: year.questions,
});
