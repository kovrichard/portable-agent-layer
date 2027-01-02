/**
 * Each step of a time box or an unattended run, as one `deadline_run` event:
 * the start, every log entry, every stop it sent back, done and the end. The
 * task, tasks, rules, log text and the reason for an early done go to the
 * content store, so the run file is only a cache once the run ends.
 */

import { isAbsolute } from "node:path";
import { appendEvent, logQuietly } from "../bronze/events";
import { minutesLeft, type Run } from "./run-mode";

export type DeadlineChange =
  "started" | "logged" | "blocked" | "waiting" | "done" | "ended";

export function logDeadlineRun(
  change: DeadlineChange,
  run: Run,
  now: Date = new Date(),
  content?: Record<string, unknown>
): void {
  logQuietly("deadline_run", () =>
    appendEvent(
      "deadline_run",
      {
        kind: run.kind,
        change,
        blocks: run.stopBlocks,
        logEntries: run.log.length,
        minutesLeft: minutesLeft(run, now),
        estimateMin: run.estimateMinutes ?? null,
        done: run.done,
        picksTasks: run.picksTasks === true,
        subagents: run.subagents ?? 0,
        ...(change === "logged" && taskOfLastEntry(run)),
      },
      { ts: now.toISOString(), project: projectOf(run), ...(content && { content }) }
    )
  );
}

/** The task's number, and the seconds since its first entry; a task with one entry has no known length. */
function taskOfLastEntry({ log }: Run): { task?: number; taskSec?: number } {
  const last = log.at(-1);
  if (!last?.task) return {};
  const first = log.find(({ task }) => task === last.task);
  if (!first || first === last) return { task: last.task };
  const ms = Date.parse(last.at) - Date.parse(first.at);

  return { task: last.task, taskSec: Math.round(ms / 1000) };
}

/** Taken from the run, because a linked worktree's folder is bound to no project. */
const projectOf = ({ scope }: Run): string | null => (isAbsolute(scope) ? null : scope);

export function logRunStarted(run: Run, now: Date = new Date()): void {
  const { task, report, tasks, fallbacks, rules, until } = run;
  logDeadlineRun("started", run, now, { task, report, tasks, fallbacks, rules, until });
}
