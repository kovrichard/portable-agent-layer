import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const ruleDraftsTable = eventsOfTypeTable({
  name: "rule-drafts",
  summary:
    "Each time PAL looked for a rule in one kind of correction, and what the user decided about the drafts",
  type: ["rule_draft", "rule_decision"],
  kept: ["kind", "outcome", "rule", "decision"],
});

/** Oldest first. */
export const ruleDraftEvents = (): LoggedEvent[] =>
  eventsFrom(ruleDraftsTable, new Date(0)).toSorted((a, b) => a.ts.localeCompare(b.ts));
