import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const deadlineRunsTable = eventsOfTypeTable({
  name: "deadline-runs",
  summary: "Each step of a time box or unattended run, with the minutes left at it",
  type: "deadline_run",
  kept: ["machine", "project", "kind", "change", "minutesLeft", "picksTasks"],
});

/** An unattended run that was marked done. */
export interface FinishedRun {
  startedAt: string;
  plannedMinutes: number;
  unusedMinutes: number;
  /** Whether it was allowed to go on with tasks it picked itself. */
  picksTasks: boolean;
}

function finishedRunsOf(steps: LoggedEvent[]): FinishedRun[] {
  const finished: FinishedRun[] = [];
  let start: LoggedEvent | null = null;

  for (const step of steps) {
    if (step.change === "started") start = step;

    if (step.change === "done" && start) {
      finished.push({
        startedAt: start.ts,
        plannedMinutes: Number(start.minutesLeft),
        unusedMinutes: Number(step.minutesLeft),
        picksTasks: start.picksTasks === true,
      });
      start = null;
    }
  }

  return finished;
}

/** A project has one run at a time on a machine, so its steps in order tell its runs apart. */
export function finishedRunsSince(project: string, since: Date): FinishedRun[] {
  const steps = eventsFrom(deadlineRunsTable, since)
    .filter((step) => step.kind === "unattended" && step.project === project)
    .sort((a, b) => a.ts.localeCompare(b.ts));

  return [...Map.groupBy(steps, (step) => step.machine).values()].flatMap(finishedRunsOf);
}
