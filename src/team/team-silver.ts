/**
 * Team silver: the tables built from one team's bronze, kept per bronze file
 * under records/silver/team/<team> and brought up to date like a personal month.
 * What shows or decides about the team reads these, never team bronze.
 */

import { existsSync } from "node:fs";
import type { BronzeMonth } from "../bronze/events";
import {
  readShelf,
  type SilverShelf,
  type SilverTable,
  teamSilverDir,
  verifySilver,
} from "../silver/silver";
import { LogError, type LogHead, logFromRecorded, type TeamLog } from "./log";
import { type LogRow, logFile, type TeamEvent, teamStreams } from "./team-bronze";

type TeamTable<Part, Table, Event extends { type: string }> = SilverTable<
  Part,
  Table,
  Event
> & {
  /** The team bronze files the table is built from. */
  files(home: string, team: string): BronzeMonth[];
};

const byTime = (events: TeamEvent[]) =>
  events.toSorted((a, b) => a.ts.localeCompare(b.ts));

/** Every publish and withdrawal of a team skill or subagent, oldest first. */
export const teamSkillEventsTable: TeamTable<TeamEvent[], TeamEvent[], TeamEvent> = {
  name: "team_skill_events",
  summary: "Every team skill and subagent version published or withdrawn, with its files",
  version: 1,
  window: "all",
  types: ["skill_published", "skill_unpublished"],
  files: teamStreams,
  fromMonth: (events) => events,
  combine: (parts) => byTime(parts.flat()),
  merge: (earlier, later) => [...earlier, ...later],
};

function logFiles(home: string, team: string): BronzeMonth[] {
  const file = logFile(home, team);

  return existsSync(file) ? [{ month: "log", file }] : [];
}

/** Every membership log entry exactly as signed, in log order. */
const teamLogTable: TeamTable<LogRow[], LogRow[], LogRow> = {
  name: "team_log",
  summary:
    "The signed membership log: who is in the team, with which role, since which entry",
  version: 1,
  window: "all",
  types: ["team_log_entry"],
  files: logFiles,
  fromMonth: (rows) => rows,
  combine: (parts) => parts.flat().toSorted((a, b) => a.n - b.n),
  merge: (earlier, later) => [...earlier, ...later],
};

const shelfOf = <Event extends { type: string }>(
  table: TeamTable<unknown, unknown, Event>,
  home: string,
  team: string
): SilverShelf => ({ root: teamSilverDir(home, team), files: table.files(home, team) });

export const readTeamSilver = <Part, Table, Event extends { type: string }>(
  table: TeamTable<Part, Table, Event>,
  home: string,
  team: string
): Table => readShelf(table, shelfOf(table, home, team));

/** Each file's stored part against the file read again in full. */
export const verifyTeamSilver = <Part, Event extends { type: string }>(
  table: TeamTable<Part, unknown, Event>,
  home: string,
  team: string
) => verifySilver(table, shelfOf(table, home, team));

/**
 * The membership log as team silver holds it: what every team decision reads.
 * It must end at the head just verified against the store; the hash chain makes
 * any changed, dropped or added entry change that head.
 */
export function teamLog(home: string, team: string, verified: LogHead): TeamLog {
  const log = logFromRecorded(
    team,
    readTeamSilver(teamLogTable, home, team).map((row) => row.raw)
  );
  if (log.head.n !== verified.n || log.head.hash !== verified.hash)
    throw new LogError(
      "tampered",
      `this machine's copy ends at entry ${log.head.n}, the team store's at ${verified.n}`
    );

  return log;
}
