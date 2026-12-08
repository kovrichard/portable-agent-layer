import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

const TYPES = [
  "team_skill_choice",
  "team_skill_approved",
  "team_skill_pin",
  "team_skill_verdict",
] as const;

export const teamSkillDecisionsTable = eventsOfTypeTable({
  name: "team-skill-decisions",
  summary:
    "Each member's own say over team skills: on or off, versions approved, versions pinned, and the change judge's verdicts",
  type: TYPES,
  kept: [...new Set(TYPES.flatMap((type) => EVENT_FIELDS[type]))],
  version: 3,
});

/** This member's team skill decisions of one kind, for one team, oldest first. */
export function teamSkillDecisions(
  type: (typeof TYPES)[number],
  team: string
): LoggedEvent[] {
  return eventsFrom(teamSkillDecisionsTable, new Date(0)).filter(
    (e) => e.type === type && e.team === team
  );
}
