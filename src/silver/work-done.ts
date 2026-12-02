import type { LoggedEvent } from "../bronze/events";
import { readSilver, type SilverTable } from "./silver";

/** A commit, or a commitment kept: what the spend bought. */
export interface WorkDone {
  id: string;
  ts: string;
  kind: "commit" | "kept";
}

function workOf(event: LoggedEvent): WorkDone[] {
  if (event.type === "commit") return [{ id: event.id, ts: event.ts, kind: "commit" }];

  return event.outcome === "kept" ? [{ id: event.id, ts: event.ts, kind: "kept" }] : [];
}

const onePerEvent = (work: WorkDone[]) => [
  ...new Map(work.map((w) => [w.id, w])).values(),
];

export const workDoneTable: SilverTable<WorkDone[], WorkDone[]> = {
  name: "work-done",
  summary: "Every commit and every commitment kept",
  version: 1,
  window: "all",
  types: ["commit", "commitment"],
  fromMonth: (events) => onePerEvent(events.flatMap(workOf)),
  combine: (parts) => onePerEvent(parts.flat()),
};

export const workDone = (asOf?: Date): WorkDone[] => readSilver(workDoneTable, asOf);
