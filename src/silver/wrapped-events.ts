import { EVENT_FIELDS, type EventType } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { firstPerId, slim } from "./rows";
import { readSilver, type SilverTable } from "./silver";

const ENVELOPE = ["id", "ts", "type", "session", "project", "runtime", "machine"];

/** The events Wrapped looks inside, and only the fields it reads of each. */
const KEPT: Partial<Record<EventType, ReadonlySet<string>>> = {
  turn: new Set([...ENVELOPE, "channel", "reply", "skimmed", "corrected"]),
  reply: new Set([...ENVELOPE, "latencySec"]),
  promise: new Set([...ENVELOPE, "change", "lateSec"]),
  project: new Set([...ENVELOPE, "change"]),
  commit: new Set(ENVELOPE),
};

const QUARTER_HOUR_MS = 900_000;

const quarterOf = (event: LoggedEvent) =>
  new Date(
    Math.floor(Date.parse(event.ts) / QUARTER_HOUR_MS) * QUARTER_HOUR_MS
  ).toISOString();

/**
 * A model call is counted and priced from the model-calls table, so here it only
 * marks the user, or PAL's background inference, at work. Every other type
 * shares one row per quarter hour.
 */
const OWN_PRESENCE: Partial<Record<EventType, readonly string[]>> = {
  model_call: ["entrypoint"],
  tool_call: [],
};

/**
 * One row per machine, session, project and quarter hour stands for every event
 * it holds; every UTC offset in use is whole quarter hours, so the row keeps
 * each event's local day and hour.
 */
function presenceOf(event: LoggedEvent): LoggedEvent {
  const own = OWN_PRESENCE[event.type as EventType];
  const kept = own ?? [];
  const ts = quarterOf(event);
  const key = [own ? event.type : null, ...kept.map((field) => event[field])];

  return {
    ...slim(event, new Set(["type", "session", "project", "machine", ...kept])),
    id: `presence|${Bun.hash(
      JSON.stringify([event.machine, event.session, event.project, ...key, ts])
    ).toString(36)}`,
    ts,
  } as LoggedEvent;
}

const loadedSkill = (event: LoggedEvent) =>
  event.type === "tool_call" && typeof event.skill === "string";

function wrappedRow(event: LoggedEvent): LoggedEvent {
  const kept = KEPT[event.type as EventType];
  if (kept) return slim(event, kept);

  if (loadedSkill(event)) return slim(event, new Set([...ENVELOPE, "skill"]));

  return presenceOf(event);
}

export const wrappedEventsTable: SilverTable<LoggedEvent[], LoggedEvent[]> = {
  name: "wrapped-events",
  summary:
    "What Wrapped reads: the events it looks inside, slimmed, and one row per machine, session, project and quarter hour for model calls, tool calls and the rest",
  version: 3,
  window: "all",
  types: Object.keys(EVENT_FIELDS) as EventType[],
  fromMonth: (events) => firstPerId(events.map(wrappedRow)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

/** Every row from `since`'s month on. */
export const wrappedEvents = (since: Date): LoggedEvent[] =>
  readSilver(wrappedEventsTable, undefined, since);
