import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const deadlineRunsTable = eventsOfTypeTable({
  name: "deadline-runs",
  summary: "Each step of a time box or unattended run, with the minutes left at it",
  type: "deadline_run",
  kept: ["machine", "project", "kind", "change", "minutesLeft", "picksTasks"],
});

export interface UnattendedRun {
  startedAt: string;
  plannedMinutes: number;
  /** What was left when it was marked done; null while it was not. */
  unusedMinutes: number | null;
  /** Whether it was allowed to go on with tasks it picked itself. */
  picksTasks: boolean;
}

function runsOf(steps: LoggedEvent[]): UnattendedRun[] {
  const runs: UnattendedRun[] = [];

  for (const step of steps) {
    if (step.change === "started")
      runs.push({
        startedAt: step.ts,
        plannedMinutes: Number(step.minutesLeft),
        unusedMinutes: null,
        picksTasks: step.picksTasks === true,
      });

    const current = runs.at(-1);
    if (step.change === "done" && current)
      current.unusedMinutes ??= Number(step.minutesLeft);
  }

  return runs;
}

/** A project has one run at a time on a machine, so its steps in order tell its runs apart. */
export function unattendedRunsSince(project: string, since: Date): UnattendedRun[] {
  const steps = eventsFrom(deadlineRunsTable, since)
    .filter((step) => step.kind === "unattended" && step.project === project)
    .sort((a, b) => a.ts.localeCompare(b.ts));

  return [...Map.groupBy(steps, (step) => step.machine).values()].flatMap(runsOf);
}
