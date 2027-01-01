import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const ruleDraftsTable = eventsOfTypeTable({
  name: "rule-drafts",
  summary:
    "Each time PAL looked for a rule in one kind of correction, each reply that passed a draft on, and what became of the drafts",
  type: ["rule_draft", "rule_draft_shown", "rule_decision"],
  kept: ["kind", "outcome", "rule", "decision"],
  version: 2,
});

/** Oldest first, and none stamped later than `now`, as a clock that runs ahead does. */
export const ruleDraftEvents = (now: Date = new Date()): LoggedEvent[] =>
  eventsFrom(ruleDraftsTable, new Date(0))
    .filter((e) => e.ts <= now.toISOString())
    .toSorted((a, b) => a.ts.localeCompare(b.ts));
