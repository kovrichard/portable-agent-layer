import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const skillChecksTable = eventsOfTypeTable({
  name: "skill-checks",
  summary:
    "Every skill use PAL looked at afterwards: what code counted and what a model said, without the texts",
  type: "skill_check",
  kept: ["session", "machine", ...EVENT_FIELDS.skill_check],
});

/** Every check, oldest first; a use two sweeps looked at counts once. */
export function skillCheckEvents(): LoggedEvent[] {
  const firstOfUse = new Map<unknown, LoggedEvent>();

  for (const check of eventsFrom(skillChecksTable, new Date(0)))
    if (!firstOfUse.has(check.use)) firstOfUse.set(check.use, check);

  return [...firstOfUse.values()];
}
