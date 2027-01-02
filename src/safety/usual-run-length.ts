/**
 * What `pal cli unattended start` says about earlier runs: which share of their
 * estimate they took. It is only shown; nothing corrects an estimate with it.
 */

import { median } from "../opinions/interaction-mood";
import { pastRunEstimates, type RunEstimateRecord } from "./run-estimates";

const MINUTE_MS = 60_000;

/** The fewest values whose middle is not also one of their ends. */
const FEWEST_RUNS = 3;

interface TimedRun {
  scope: string;
  /** What the run took, divided by its estimate. */
  share: number;
}

/** Less was left than one of the run's own tasks took on average, so time ended it and not the work. */
function endedByDeadline(run: RunEstimateRecord, finishedAt: string, took: number) {
  const left = (Date.parse(run.until) - Date.parse(finishedAt)) / MINUTE_MS;

  return left < took / (run.tasks.length + run.fallbacks.length);
}

function timedRun(run: RunEstimateRecord): TimedRun[] {
  const { scope, estimateMinutes, actualMinutes, finishedAt } = run;
  if (!estimateMinutes || !actualMinutes || !finishedAt) return [];

  return endedByDeadline(run, finishedAt, actualMinutes)
    ? []
    : [{ scope, share: actualMinutes / estimateMinutes }];
}

const middle = (shares: number[]): number => median(shares) ?? 1;

/** How far the middle of the other runs in `pool` is from each of `runs`, on average and as a factor's logarithm. */
function averageMiss(runs: TimedRun[], pool: TimedRun[]): number {
  const misses = runs.map((run) => {
    const others = pool.filter((other) => other !== run).map(({ share }) => share);

    return Math.abs(Math.log(run.share / middle(others)));
  });

  return misses.reduce((sum, miss) => sum + miss, 0) / misses.length;
}

/** A project has enough runs once they foretell each other at least as well as the runs of all projects do. */
const areEnough = (own: TimedRun[], all: TimedRun[]): boolean =>
  own.length >= FEWEST_RUNS && averageMiss(own, own) <= averageMiss(own, all);

const percent = (share: number): string => `${Math.round(share * 100)}%`;

function spread(runs: TimedRun[]): string {
  const shares = runs.map(({ share }) => share).sort((a, b) => a - b);
  const lowerHalf = shares.slice(0, Math.ceil(shares.length / 2));
  const upperHalf = shares.slice(Math.floor(shares.length / 2));

  return `usually took ${percent(middle(shares))} of their estimate, half of them between ${percent(middle(lowerHalf))} and ${percent(middle(upperHalf))} (${runs.length} runs that ended before their deadline).`;
}

const FOR_THE_AGENDA =
  "Say this next to your estimate in the agenda; the estimate itself stays as you gave it.";

/** Null while there are too few runs to say anything. */
export function usualRunLength(scope: string): string | null {
  const all = pastRunEstimates().flatMap(timedRun);
  const own = all.filter((run) => run.scope === scope);

  if (areEnough(own, all)) return `Past runs here ${spread(own)} ${FOR_THE_AGENDA}`;

  if (all.length < FEWEST_RUNS) return null;

  return `Past runs in all your projects ${spread(all)} This project has too few runs of its own to go by. ${FOR_THE_AGENDA}`;
}
