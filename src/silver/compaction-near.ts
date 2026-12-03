import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const compactionNearTable = eventsOfTypeTable({
  name: "compaction-near",
  summary:
    "Every time the shadow rule judged a compaction close, with the window it used",
  type: "compaction_near",
  kept: ["session", ...EVENT_FIELDS.compaction_near],
});

export const compactionNearSince = (since: Date): LoggedEvent[] =>
  eventsFrom(compactionNearTable, since);
