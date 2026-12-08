import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

const TYPES = ["ticket", "decision", "project"] as const;

export const shareCandidatesTable = eventsOfTypeTable({
  name: "share-candidates",
  summary:
    "Every ticket, decision and project event with its project: what team share rules choose from",
  type: TYPES,
  kept: ["project", "share", ...new Set(TYPES.flatMap((type) => EVENT_FIELDS[type]))],
  version: 2,
});

export const shareCandidates = (since: Date): LoggedEvent[] =>
  eventsFrom(shareCandidatesTable, since);
