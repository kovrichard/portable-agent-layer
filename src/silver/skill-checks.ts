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

/** Every check ever made, oldest first: what the daily limit and the cost count. */
export const checksMade = (): LoggedEvent[] => eventsFrom(skillChecksTable, new Date(0));

/** A use looked at twice counts once, by its first check. */
export function oncePerUse(checks: readonly LoggedEvent[]): LoggedEvent[] {
  const first = new Map<unknown, LoggedEvent>();

  for (const check of checks) if (!first.has(check.use)) first.set(check.use, check);

  return [...first.values()];
}

export const skillCheckEvents = (): LoggedEvent[] => oncePerUse(checksMade());
