import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const syncsTable = eventsOfTypeTable({
  name: "syncs",
  summary: "When each sync that changed anything ran",
  type: "sync",
  kept: [],
});

export const syncsSince = (since: Date): LoggedEvent[] => eventsFrom(syncsTable, since);
