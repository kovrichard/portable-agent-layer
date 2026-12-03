import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const sessionStartsTable = eventsOfTypeTable({
  name: "session-starts",
  summary: "When each session started",
  type: "session_start",
  kept: ["session"],
});

export const sessionStartsSince = (since: Date): LoggedEvent[] =>
  eventsFrom(sessionStartsTable, since);
