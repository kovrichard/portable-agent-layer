import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const bugSignalsTable = eventsOfTypeTable({
  name: "bug-signals",
  summary: "Every shadow signal that PAL itself may be broken, without its message",
  type: "pal_bug_signal",
  kept: EVENT_FIELDS.pal_bug_signal,
});

export const bugSignalsSince = (since: Date): LoggedEvent[] =>
  eventsFrom(bugSignalsTable, since);
