import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const contextFootprintTable = eventsOfTypeTable({
  name: "context-footprint",
  summary: "What each session start injected and how much each hook run printed",
  type: ["context_injected", "hook_run"],
  kept: [
    "session",
    ...EVENT_FIELDS.context_injected,
    "hook",
    "event",
    "part",
    "outputChars",
  ],
});

export const contextFootprintSince = (since: Date): LoggedEvent[] =>
  eventsFrom(contextFootprintTable, since);
