import type { LoggedEvent } from "../../../bronze/events";
import { localClock } from "../../../core/wall-clock";
import { isUserActivity } from "../../../silver/project-activity";
import type { Best } from "./records";
import { dayOf, ofType, type Tally, tally } from "./year";

export interface WrappedHabits {
  mostActiveHour: Best | null;
  mostActiveWeekday: Best | null;
  mostActiveMonth: Best | null;
  nightShare: number | null;
  weekendShare: number | null;
  channels: Tally[];
  skimRate: number | null;
  correctionRate: number | null;
  hours: number[];
  weekdays: Tally[];
  months: Tally[];
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface HourSlot {
  day: string;
  hour: number;
  weekday: string;
}

const NIGHT_FROM = 22;
const NIGHT_UNTIL = 6;
const WEEKEND = new Set(["Sat", "Sun"]);

/** One slot per local hour with any of the user's own activity, however busy it was. */
function activeSlots(events: LoggedEvent[]): HourSlot[] {
  const slots = new Map<string, HourSlot>();

  for (const e of events.filter(isUserActivity)) {
    const day = dayOf(e);
    const clock = localClock(new Date(e.ts));
    slots.set(`${day} ${clock.hour}`, { day, ...clock });
  }

  return [...slots.values()];
}

function shareOf<T>(items: T[], matches: (item: T) => boolean): number | null {
  return items.length === 0 ? null : items.filter(matches).length / items.length;
}

/** Ties go to the first label, which for hours and months is the earliest. */
function busiest(slots: HourSlot[], labelOf: (slot: HourSlot) => string): Best | null {
  const [top] = tally(slots, labelOf);

  return top ? { value: top.count, label: top.name } : null;
}

const hourOf = ({ hour }: HourSlot) => `${String(hour).padStart(2, "0")}:00`;

const isNight = ({ hour }: HourSlot) => hour >= NIGHT_FROM || hour < NIGHT_UNTIL;

export const channelOf = (turn: LoggedEvent) =>
  typeof turn.channel === "string" ? turn.channel : "terminal";

function slotsPerHour(slots: HourSlot[]): number[] {
  return Array.from(
    { length: 24 },
    (_, hour) => slots.filter((s) => s.hour === hour).length
  );
}

function slotsPerWeekday(slots: HourSlot[]): Tally[] {
  return WEEKDAYS.map((name) => ({
    name,
    count: slots.filter((s) => s.weekday === name).length,
  }));
}

/** Every month from January to the last one with activity, quiet months included. */
function slotsPerMonth(slots: HourSlot[]): Tally[] {
  const months = slots.map((s) => s.day.slice(0, 7)).sort();
  const last = months.at(-1);
  if (last === undefined) return [];
  const year = last.slice(0, 4);
  const lastMonth = Number(last.slice(5, 7));

  return Array.from({ length: lastMonth }, (_, i) => {
    const name = `${year}-${String(i + 1).padStart(2, "0")}`;

    return { name, count: months.filter((m) => m === name).length };
  });
}

/** Skimming is only measured on a turn that answered a reply. */
export function wrappedHabits(events: LoggedEvent[]): WrappedHabits {
  const slots = activeSlots(events);
  const turns = ofType(events, "turn");

  return {
    mostActiveHour: busiest(slots, hourOf),
    mostActiveWeekday: busiest(slots, (s) => s.weekday),
    mostActiveMonth: busiest(slots, (s) => s.day.slice(0, 7)),
    nightShare: shareOf(slots, isNight),
    weekendShare: shareOf(slots, (s) => WEEKEND.has(s.weekday)),
    channels: tally(turns, channelOf),
    skimRate: shareOf(
      turns.filter((t) => t.reply !== null && t.reply !== undefined),
      (t) => t.skimmed === true
    ),
    correctionRate: shareOf(turns, (t) => t.corrected === true),
    hours: slotsPerHour(slots),
    weekdays: slotsPerWeekday(slots),
    months: slotsPerMonth(slots),
  };
}
