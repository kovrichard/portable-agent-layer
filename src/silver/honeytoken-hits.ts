import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const honeytokenHitsTable = eventsOfTypeTable({
  name: "honeytoken-hits",
  summary: "Every use of a stolen decoy that dyepack reported",
  type: "honeytoken_triggered",
  kept: EVENT_FIELDS.honeytoken_triggered,
});

export const honeytokenHits = (): LoggedEvent[] =>
  eventsFrom(honeytokenHitsTable, new Date(0));
