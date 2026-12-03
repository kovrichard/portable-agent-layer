import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const heartbeatsTable = eventsOfTypeTable({
  name: "heartbeats",
  summary: "Every telemetry heartbeat, sent or skipped, with what it carried",
  type: "pal_heartbeat",
  kept: EVENT_FIELDS.pal_heartbeat,
});

export const heartbeatsSince = (since: Date): LoggedEvent[] =>
  eventsFrom(heartbeatsTable, since);
