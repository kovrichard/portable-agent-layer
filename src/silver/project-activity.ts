import type { LoggedEvent } from "../bronze/events";
import { firstPerId, slim } from "./rows";
import { readSilver, type SilverTable } from "./silver";

export const isUserActivity = (e: LoggedEvent) =>
  e.type === "commit" ||
  e.type === "turn" ||
  (e.type === "model_call" && e.entrypoint !== "sdk-cli");

const KEPT = new Set(["id", "ts", "type", "project", "runtime", "channel"]);

const inProject = (events: LoggedEvent[]) =>
  firstPerId(
    events
      .filter((e) => isUserActivity(e) && typeof e.project === "string")
      .map((e) => slim(e, KEPT))
  );

export const projectActivityTable: SilverTable<LoggedEvent[], LoggedEvent[]> = {
  name: "project-activity",
  summary: "The user's own turns, commits and model calls that landed in a project",
  version: 2,
  window: "all",
  types: ["commit", "turn", "model_call"],
  fromMonth: inProject,
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

export const userActivity = (): LoggedEvent[] => readSilver(projectActivityTable);
