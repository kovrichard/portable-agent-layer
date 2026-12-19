import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const teamShareTable = eventsOfTypeTable({
  name: "team-share",
  summary:
    "Each time this person turned publishing to a team on or off, or backfilled it",
  type: "team_share",
  kept: ["team", "action", "since"],
  version: 2,
});

export const teamShareSwitches = (): LoggedEvent[] =>
  eventsFrom(teamShareTable, new Date(0));
