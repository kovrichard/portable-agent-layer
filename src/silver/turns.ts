import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { firstPerId, slim } from "./rows";
import { readSilver, type SilverTable } from "./silver";

const KEPT = new Set<string>([
  "id",
  "ts",
  "type",
  "session",
  "channel",
  "runtime",
  "project",
  ...EVENT_FIELDS.turn,
]);

const slimTurns = (events: LoggedEvent[]) => firstPerId(events.map((e) => slim(e, KEPT)));

export const turnsTable: SilverTable<LoggedEvent[], LoggedEvent[]> = {
  name: "turns",
  summary: "Every message the user sent, measured, without its text",
  version: 3,
  window: "all",
  types: ["turn"],
  fromMonth: slimTurns,
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

/** Every turn, or only those of `since`'s month onward. */
export const measuredTurns = (since?: Date): LoggedEvent[] =>
  readSilver(turnsTable, undefined, since);
