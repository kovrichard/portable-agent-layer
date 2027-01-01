/**
 * Whether a minimum run reached its bar, read from what the agent wrote: every
 * bar dimension opens with its name and a target out of ten, and every round
 * scores those names. A score is only as honest as its author, so past the floor
 * a fresh reader's scores replace the agent's own.
 */

import { isOver, type Run } from "./run-mode";

interface MissedTarget {
  name: string;
  target: number;
  score: number | null;
}

const OUT_OF_TEN = String.raw`(?<![\d.])(10|\d(?:\.\d+)?)\s*/\s*10(?![\d.]*\d)`;
const DIMENSION = new RegExp(String.raw`^\s*([^:]+?)\s*:.*?${OUT_OF_TEN}`, "s");

function readDimension(dimension: string): { name: string; target: number } | null {
  const [, name, target] = DIMENSION.exec(dimension) ?? [];

  return name ? { name, target: Number(target) } : null;
}

function scoreOf(name: string, scores: string): number | null {
  const opening = String.raw`(?:^|[,;\n])\s*${RegExp.escape(name)}\s*:\s*`;
  const scored = new RegExp(opening + OUT_OF_TEN, "i").exec(scores);

  return scored ? Number(scored[1]) : null;
}

function missedIn(bar: string[], scores: string): MissedTarget[] {
  return bar.flatMap((dimension) => {
    const read = readDimension(dimension);
    if (!read) return [];
    const score = scoreOf(read.name, scores);

    return score !== null && score >= read.target ? [] : [{ ...read, score }];
  });
}

/** Why the floor could not be judged by this bar, or null when every dimension has a target. */
export function targetProblem(bar: string[]): string | null {
  const unreadable = bar.filter((dimension) => readDimension(dimension) === null);
  if (unreadable.length === 0) return null;

  return `this run goes on past its floor while a score is under its target, so each --bar needs a target out of ten: "<dimension>: 9/10, <what that means and how it is checked>". Without one: ${unreadable.join(" | ")}`;
}

/** Why these scores cannot be compared with the bar, or null when every dimension has one. */
export function scoreProblem(bar: string[], scores: string): string | null {
  const unscored = missedIn(bar, scores).filter((missed) => missed.score === null);
  if (unscored.length === 0) return null;
  const expected = unscored.map(({ name }) => `${name}: n/10`).join(", ");

  return `score every dimension by its name in the bar; --scores lacks "${expected}"`;
}

export const dimensionNames = (bar: string[]): string[] =>
  bar.flatMap((dimension) => readDimension(dimension)?.name ?? []);

/** What the last round left under its target, by a fresh reader's scores when it has them; a run with no round has shown nothing yet. */
export function missedTargets(run: Run): MissedTarget[] {
  const last = run.rounds?.at(-1);

  return missedIn(run.bar ?? [], last?.reader?.scores ?? last?.scores ?? "");
}

const inExtraTime = (run: Run, now: Date): boolean =>
  run.latestEnd !== undefined && isOver(run, now) && now < new Date(run.latestEnd);

/** What keeps a run going past its floor: empty before it, after its latest end, or once the bar is reached. */
export const targetsPastFloor = (run: Run, now: Date): MissedTarget[] =>
  inExtraTime(run, now) ? missedTargets(run) : [];

/** Each check costs money, so after these the agent's own scores decide again. */
export const MAX_READER_CHECKS = 2;

/** The agent says every target is reached, and nobody else has looked yet. */
export function awaitsReader(run: Run, now: Date): boolean {
  const reading = !run.readerOff && (run.readerChecks ?? 0) < MAX_READER_CHECKS;

  return (
    reading &&
    inExtraTime(run, now) &&
    missedTargets(run).length === 0 &&
    !run.rounds?.at(-1)?.reader
  );
}

export const missedText = (missed: MissedTarget[]): string =>
  missed
    .map(({ name, target, score }) =>
      score === null
        ? `${name} has no score yet (target ${target}/10)`
        : `${name} is at ${score}/10 (target ${target}/10)`
    )
    .join(", ");
