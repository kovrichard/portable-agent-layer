import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const feedbackTable = eventsOfTypeTable({
  name: "feedback",
  summary:
    "Each message the user sent past a question of the feedback row, and what became of the question",
  type: ["feedback_seen", "feedback_answer"],
  kept: EVENT_FIELDS.feedback_answer,
});

/** Oldest first, and none stamped later than `now`, as a clock that runs ahead does. */
export const feedbackEvents = (now: Date = new Date()): LoggedEvent[] =>
  eventsFrom(feedbackTable, new Date(0))
    .filter((e) => e.ts <= now.toISOString())
    .toSorted((a, b) => a.ts.localeCompare(b.ts));
