/**
 * Team silver: the tables built from one team's bronze streams, kept per stream
 * under records/silver/team/<team> and brought up to date like a personal month.
 * What shows or decides about the team reads these, never the streams.
 */

import {
  readShelf,
  type SilverShelf,
  type SilverTable,
  teamSilverDir,
  verifySilver,
} from "../silver/silver";
import { type TeamEvent, teamStreams } from "./team-bronze";

type TeamTable<Part, Table> = SilverTable<Part, Table, TeamEvent>;

const byTime = (events: TeamEvent[]) =>
  events.toSorted((a, b) => a.ts.localeCompare(b.ts));

/** Every publish and withdrawal of a team skill or subagent, oldest first. */
export const teamSkillEventsTable: TeamTable<TeamEvent[], TeamEvent[]> = {
  name: "team_skill_events",
  summary: "Every team skill and subagent version published or withdrawn, with its files",
  version: 1,
  window: "all",
  types: ["skill_published", "skill_unpublished"],
  fromMonth: (events) => events,
  combine: (parts) => byTime(parts.flat()),
  merge: (earlier, later) => [...earlier, ...later],
};

const teamShelf = (home: string, team: string): SilverShelf => ({
  root: teamSilverDir(home, team),
  files: teamStreams(home, team),
});

export const readTeamSilver = <Part, Table>(
  table: TeamTable<Part, Table>,
  home: string,
  team: string
): Table => readShelf(table, teamShelf(home, team));

/** Each stream's stored part against the stream read again in full. */
export const verifyTeamSilver = <Part>(
  table: TeamTable<Part, unknown>,
  home: string,
  team: string
) => verifySilver(table, teamShelf(home, team));
