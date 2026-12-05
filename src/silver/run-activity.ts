import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";
import { ROW_DAYS } from "./model-call-rows";

/** A run's statistics are gathered while it runs, so its rows only need recent days. */
export const runActivityTable = eventsOfTypeTable({
  name: "run-activity",
  summary:
    "The last 30 days of turns, tool calls, edits, commits and compactions, with session, machine and folder",
  window: { days: ROW_DAYS },
  type: ["turn", "tool_call", "action", "commit", "compaction"],
  version: 2,
  kept: [
    "machine",
    "programs",
    "session",
    "cwd",
    "outcome",
    "tool",
    "program",
    "skill",
    "subagent",
    "linesAdded",
    "linesRemoved",
    "added",
    "deleted",
  ],
});

export const runActivitySince = (since: Date): LoggedEvent[] =>
  eventsFrom(runActivityTable, since);
