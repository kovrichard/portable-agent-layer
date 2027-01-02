/**
 * What `pal cli unattended start` says about earlier runs: which share of their
 * estimate they took. It is only shown; nothing corrects an estimate with it.
 */

import { logError } from "../core/log";
import { localDateRange } from "../core/wall-clock";
import { median } from "../opinions/interaction-mood";
import { pastRunEstimates, type RunEstimateRecord } from "./run-estimates";

const MINUTE_MS = 60_000;

/** The fewest values whose middle is not also one of their ends. */
const FEWEST_RUNS = 3;

type FinishedRun = RunEstimateRecord & {
  estimateMinutes: number;
  actualMinutes: number;
  finishedAt: string;
};

interface TimedRun {
  scope: string;
  /** What the run took, divided by its estimate. */
  share: number;
  startedAt: number;
}

const isPositive = (value: unknown): boolean => typeof value === "number" && value > 0;

const isMoment = (value: unknown): boolean =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

/** Any line of the store can be damaged, so a record is checked before it is used. */
function isFinished(run: RunEstimateRecord | null): run is FinishedRun {
  return (
    typeof run?.scope === "string" &&
    [run.estimateMinutes, run.actualMinutes].every(isPositive) &&
    [run.startedAt, run.until, run.finishedAt].every(isMoment) &&
    [run.tasks, run.fallbacks].every(Array.isArray)
  );
}

/** Less was left than one of the run's own tasks took on average, so time ended it and not the work. */
function endedByDeadline(run: FinishedRun): boolean {
  const left = (Date.parse(run.until) - Date.parse(run.finishedAt)) / MINUTE_MS;

  return left < run.actualMinutes / (run.tasks.length + run.fallbacks.length);
}

const timedRuns = (): TimedRun[] =>
  pastRunEstimates()
    .filter(isFinished)
    .filter((run) => !endedByDeadline(run))
    .map(({ scope, actualMinutes, estimateMinutes, startedAt }) => ({
      scope,
      share: actualMinutes / estimateMinutes,
      startedAt: Date.parse(startedAt),
    }));

const middle = (shares: number[]): number => median(shares) ?? 1;

/** How far the middle of the other runs in `pool` is from each of `runs`, on average and as a factor's logarithm. */
function averageMiss(runs: TimedRun[], pool: TimedRun[]): number {
  const misses = runs.map((run) => {
    const others = pool.filter((other) => other !== run).map(({ share }) => share);

    return Math.abs(Math.log(run.share / middle(others)));
  });

  return misses.reduce((sum, miss) => sum + miss, 0) / misses.length;
}

/** Null once a project's own runs foretell each other at least as well as the runs of all projects do. */
function whyNotOwnRuns(own: TimedRun[], all: TimedRun[]): string | null {
  if (own.length < FEWEST_RUNS)
    return "This project has too few runs of its own to go by.";

  return averageMiss(own, own) <= averageMiss(own, all)
    ? null
    : "This project's own runs differ too much from each other to go by.";
}

interface Spread {
  lower: number;
  middle: number;
  upper: number;
}

function spreadOf(runs: TimedRun[]): Spread {
  const shares = runs.map(({ share }) => share).sort((a, b) => a - b);

  return {
    lower: middle(shares.slice(0, Math.ceil(shares.length / 2))),
    middle: middle(shares),
    upper: middle(shares.slice(Math.floor(shares.length / 2))),
  };
}

const percent = (share: number): string => `${Math.round(share * 100)}%`;

function whatTheyTook(runs: TimedRun[]): string {
  const { lower, middle: usual, upper } = spreadOf(runs);
  const starts = runs.map(({ startedAt }) => startedAt);
  const period = localDateRange(
    new Date(Math.min(...starts)),
    new Date(Math.max(...starts))
  );

  return `usually took ${percent(usual)} of their estimate, half of them between ${percent(lower)} and ${percent(upper)} (${runs.length} runs that ended before their deadline, ${period}).`;
}

/** Only when the middle halves of two projects do not meet, so one number for both fits neither. */
function projectsDiffer(all: TimedRun[]): string[] {
  const projects = [...Map.groupBy(all, ({ scope }) => scope).values()]
    .filter((runs) => runs.length >= FEWEST_RUNS)
    .map(spreadOf)
    .sort((a, b) => a.middle - b.middle);
  const [lowest, highest] = [projects.at(0), projects.at(-1)];
  if (!lowest || !highest || lowest.upper >= highest.lower) return [];

  return [
    `Projects differ a lot: one usually took ${percent(lowest.middle)}, another ${percent(highest.middle)}.`,
  ];
}

const FOR_THE_AGENDA =
  "Say this next to your estimate in the agenda; the estimate itself stays as you gave it.";

function sentences(scope: string): string[] {
  const all = timedRuns();
  const own = all.filter((run) => run.scope === scope);
  const whyAll = whyNotOwnRuns(own, all);

  if (!whyAll) return [`Past runs here ${whatTheyTook(own)}`, FOR_THE_AGENDA];

  if (all.length < FEWEST_RUNS) return [];

  return [
    `Past runs in all your projects ${whatTheyTook(all)}`,
    ...projectsDiffer(all),
    whyAll,
    FOR_THE_AGENDA,
  ];
}

/** Null while there are too few runs to say anything, and when they cannot be read: past runs never stop a start. */
export function usualRunLength(scope: string): string | null {
  try {
    return sentences(scope).join(" ") || null;
  } catch (err) {
    logError("usual-run-length", err);

    return null;
  }
}
