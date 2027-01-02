import type { EventType } from "./event-fields";
import { eventTextMonths, type LoggedEvent } from "./events";
import { scanMonth } from "./month-tail";

export type EventText = Record<string, unknown>;

/** The stored text of the given events, reading only the months they are in. */
export function textsOf(
  events: readonly Pick<LoggedEvent, "id" | "ts">[],
  types: readonly EventType[]
): Map<string, EventText> {
  const ids = new Set(events.map(({ id }) => id));
  const months = new Set(events.map(({ ts }) => ts.slice(0, 7)));
  const texts = new Map<string, EventText>();

  for (const month of eventTextMonths().filter((m) => months.has(m.month)))
    scanMonth(
      month,
      0,
      (type) => types.includes(type as EventType),
      (row) => {
        if (ids.has(row.id)) texts.set(row.id, row);
      }
    );

  return texts;
}
