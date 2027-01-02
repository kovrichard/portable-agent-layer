import type { EventType } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { firstPerId, slim } from "./rows";
import { readSilver, type SilverTable, type SilverWindow } from "./silver";

interface EventsOfType {
  name: string;
  summary: string;
  type: EventType | readonly EventType[];
  kept: readonly string[];
  /** Which of those events are rows; every one when left out. */
  where?: (event: LoggedEvent) => boolean;
  /** Raised whenever `kept` or `where` changes, so every stored month is built again. */
  version?: number;
  /** How far back the rows reach; older months are not kept. */
  window?: SilverWindow;
}

/** One or a few event types' events, each with only the fields its readers use; an id seen twice is one event. */
export function eventsOfTypeTable({
  name,
  summary,
  type,
  kept,
  where = () => true,
  version = 1,
  window = "all",
}: EventsOfType): SilverTable<LoggedEvent[], LoggedEvent[]> {
  const fields = new Set(["id", "ts", "type", ...kept]);
  const slimmed = (events: LoggedEvent[]) =>
    firstPerId(events.filter(where).map((e) => slim(e, fields)));

  return {
    name,
    summary,
    version,
    window,
    types: typeof type === "string" ? [type] : type,
    fromMonth: slimmed,
    combine: (parts) => firstPerId(parts.flat()),
    merge: (earlier, later) => firstPerId([...earlier, ...later]),
  };
}

/** The table's events at or after `since`, oldest first. */
export function eventsFrom(
  table: SilverTable<LoggedEvent[], LoggedEvent[]>,
  since: Date
): LoggedEvent[] {
  const from = since.toISOString();

  return readSilver(table, undefined, since).filter((event) => event.ts >= from);
}
