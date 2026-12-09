/**
 * Team silver: every event of team bronze this machine holds, slimmed, per team,
 * with the events their authors retracted left out.
 */

import type { LoggedEvent } from "../bronze/events";
import {
  RETRACTED,
  retractedKeys,
  TEAM_EVENT_TYPES,
  teamOfPart,
} from "../bronze/team-streams";
import { readSilver, type SilverTable } from "./silver";

/** A team stream line as team bronze writes it. */
interface TeamLine {
  id: string;
  ts: string;
  type: string;
  member: string;
  fields?: Record<string, unknown>;
}

export interface TeamRow {
  id: string;
  ts: string;
  type: string;
  member: string;
  fields: Record<string, unknown>;
}

interface StreamPart {
  team: string;
  rows: TeamRow[];
}

/** A retraction keeps the id it names, the only field a reader of this table needs. */
function rowOf(line: LoggedEvent): TeamRow {
  const event = line as unknown as TeamLine;

  return {
    id: event.id,
    ts: event.ts,
    type: event.type,
    member: event.member,
    fields: event.type === RETRACTED ? { event: event.fields?.event } : {},
  };
}

/** Each team's events, oldest first, retracted ones and the retractions themselves left out. */
function byTeam(parts: StreamPart[]): Map<string, TeamRow[]> {
  const teams = new Map<string, TeamRow[]>();

  for (const { team, rows } of parts)
    teams.set(team, [...(teams.get(team) ?? []), ...rows]);

  for (const [team, rows] of teams) {
    const hidden = retractedKeys(rows);
    teams.set(
      team,
      rows
        .filter((r) => r.type !== RETRACTED && !hidden.has(`${r.member}:${r.id}`))
        .sort((a, b) => a.ts.localeCompare(b.ts))
    );
  }

  return teams;
}

export const teamEventsTable: SilverTable<StreamPart, Map<string, TeamRow[]>> = {
  name: "team-events",
  summary:
    "Every team event this machine holds, per team, without the ones their authors retracted",
  version: 1,
  window: "all",
  source: "team",
  types: TEAM_EVENT_TYPES,
  fromMonth: (events, part = "") => ({ team: teamOfPart(part), rows: events.map(rowOf) }),
  combine: byTeam,
  merge: (earlier, later) => ({
    team: earlier.team,
    rows: [...earlier.rows, ...later.rows],
  }),
};

export const teamEventRows = (team: string): TeamRow[] =>
  readSilver(teamEventsTable).get(team) ?? [];
