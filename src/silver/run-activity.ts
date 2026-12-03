import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const runActivityTable = eventsOfTypeTable({
  name: "run-activity",
  summary:
    "Every turn, tool call, edit, commit and compaction, with its session and folder",
  type: ["turn", "tool_call", "action", "commit", "compaction"],
  kept: [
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
