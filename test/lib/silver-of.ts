import type { EventType } from "../../src/bronze/event-fields";
import type { LoggedEvent } from "../../src/bronze/events";
import type { SilverTable } from "../../src/silver/silver";

/** What a silver table reads from these events, as if they were one month of bronze. */
export function silverOf<Part, Table>(
  table: SilverTable<Part, Table>,
  events: LoggedEvent[]
): Table {
  const ofTypes = events.filter((e) =>
    (table.types as readonly string[]).includes(e.type as EventType)
  );

  return table.combine([table.fromMonth(ofTypes)]);
}
