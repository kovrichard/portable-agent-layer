import { EVENT_FIELDS, type EventType } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { firstPerId, slim } from "./rows";
import { readSilver, type SilverTable } from "./silver";

const ENVELOPE = ["id", "ts", "type", "session", "project", "runtime", "machine"];

const TOKENS = [
  "inputTokens",
  "outputTokens",
  "cacheWrite5m",
  "cacheWrite1h",
  "cacheRead",
];

/** The events Wrapped looks inside, and only the fields it reads of each. */
const KEPT: Partial<Record<EventType, ReadonlySet<string>>> = {
  model_call: new Set([
    ...ENVELOPE,
    ...TOKENS,
    "entrypoint",
    "model",
    "cwd",
    "billing",
    "plan",
    "extraUsage",
    "costUsd",
  ]),
  turn: new Set([...ENVELOPE, "channel", "reply", "skimmed", "corrected"]),
  reply: new Set([...ENVELOPE, "latencySec"]),
  tool_call: new Set([...ENVELOPE, "skill"]),
  promise: new Set([...ENVELOPE, "change", "lateSec"]),
  project: new Set([...ENVELOPE, "change"]),
  commit: new Set(ENVELOPE),
};

const QUARTER_HOUR_MS = 900_000;

/**
 * Any other event only shows a session and a project at work, so one row per
 * session, project and quarter hour stands for all of them; every UTC offset in
 * use is whole quarter hours, so the row keeps each event's local day.
 */
function presenceOf(event: LoggedEvent): LoggedEvent {
  const quarter = Math.floor(Date.parse(event.ts) / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
  const ts = new Date(quarter).toISOString();

  return {
    ...slim(event, new Set(["type", "session", "project", "machine"])),
    id: `presence|${event.machine}|${event.session}|${event.project}|${ts}`,
    ts,
  } as LoggedEvent;
}

const wrappedRow = (event: LoggedEvent) => {
  const kept = KEPT[event.type as EventType];

  return kept ? slim(event, kept) : presenceOf(event);
};

export const wrappedEventsTable: SilverTable<LoggedEvent[], LoggedEvent[]> = {
  name: "wrapped-events",
  summary:
    "What Wrapped reads: the events it looks inside, slimmed, and one row per machine, session, project and quarter hour for the rest",
  version: 2,
  window: "all",
  types: Object.keys(EVENT_FIELDS) as EventType[],
  fromMonth: (events) => firstPerId(events.map(wrappedRow)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

/** Every row from `since`'s month on. */
export const wrappedEvents = (since: Date): LoggedEvent[] =>
  readSilver(wrappedEventsTable, undefined, since);
