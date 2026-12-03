import type { LoggedEvent } from "../bronze/events";
import { slim } from "./rows";
import { readSilver, type SilverTable } from "./silver";

export const isUserActivity = (e: LoggedEvent) =>
  e.type === "commit" ||
  e.type === "turn" ||
  (e.type === "model_call" && e.entrypoint !== "sdk-cli");

const KEPT = new Set(["id", "ts", "type", "project", "runtime", "channel"]);

/**
 * A model call only marks the project at work, and between a minute's first and
 * last call no gap can open, so those two stand for every call of the minute.
 */
const edgesOf = (call: LoggedEvent): LoggedEvent[] =>
  (["first", "last"] as const).map(
    (edge) =>
      ({
        id: `calls|${call.project}|${call.ts.slice(0, 16)}|${edge}`,
        ts: call.ts,
        type: "model_call",
        project: call.project,
      }) as LoggedEvent
  );

const isFirst = (row: LoggedEvent) => row.id.endsWith("|first");

/** Each id once: a minute's earliest call for its first edge, its latest for its last. */
function kept(rows: LoggedEvent[]): LoggedEvent[] {
  const byId = new Map<string, LoggedEvent>();

  for (const row of rows) {
    const seen = byId.get(row.id);
    const replaces =
      seen?.type === "model_call" && (isFirst(row) ? row.ts < seen.ts : row.ts > seen.ts);
    if (!seen || replaces) byId.set(row.id, row);
  }

  return [...byId.values()];
}

const inProject = (events: LoggedEvent[]) =>
  kept(
    events
      .filter((e) => isUserActivity(e) && typeof e.project === "string")
      .flatMap((e) => (e.type === "model_call" ? edgesOf(e) : [slim(e, KEPT)]))
  );

export const projectActivityTable: SilverTable<LoggedEvent[], LoggedEvent[]> = {
  name: "project-activity",
  summary:
    "The user's own turns and commits that landed in a project, and each minute their model calls did",
  version: 3,
  window: "all",
  types: ["commit", "turn", "model_call"],
  fromMonth: inProject,
  combine: (parts) => kept(parts.flat()),
  merge: (earlier, later) => kept([...earlier, ...later]),
};

export const userActivity = (): LoggedEvent[] => readSilver(projectActivityTable);
