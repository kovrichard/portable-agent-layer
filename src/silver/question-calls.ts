import type { LoggedEvent } from "../bronze/events";
import { firstPerId, slim } from "./rows";
import { readSilver, type SilverTable } from "./silver";

const KEPT = new Set([
  "id",
  "ts",
  "session",
  "project",
  "runtime",
  "machine",
  "promptWaitSec",
  "outcome",
  "toolUseId",
]);

const slimCalls = (events: LoggedEvent[]) =>
  firstPerId(
    events.filter((e) => e.tool === "AskUserQuestion").map((e) => slim(e, KEPT))
  );

/** Where and how each multiple-choice question was asked: its session, project and how long the user took. */
export const questionCallsTable: SilverTable<LoggedEvent[], LoggedEvent[]> = {
  name: "question-calls",
  summary:
    "Each multiple-choice question call's session, project, agent, machine, how long the user took and how it ended",
  version: 2,
  window: "all",
  types: ["tool_call"],
  fromMonth: slimCalls,
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

export const questionCallsSince = (since: Date): LoggedEvent[] =>
  readSilver(questionCallsTable, undefined, since);
