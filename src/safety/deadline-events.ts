/**
 * Each step of a time box or an unattended run, as one `deadline_run` event:
 * the start, every log entry, every stop it sent back, done and the end. The
 * task, tasks, rules, log text and the reason for an early done go to the
 * content store, so the run file is only a cache once the run ends. An entry
 * logged with a task number carries it: a task's first entry is its start and
 * its last one its end.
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
        ...(change === "logged" && { task: run.log.at(-1)?.task }),
      },
      { ts: now.toISOString(), project: projectOf(run), ...(content && { content }) }
    )
  );
}

/** Taken from the run, because a linked worktree's folder is bound to no project. */
const projectOf = ({ scope }: Run): string | null => (isAbsolute(scope) ? null : scope);

export function logRunStarted(run: Run, now: Date = new Date()): void {
  const { task, report, tasks, fallbacks, rules, until } = run;
  logDeadlineRun("started", run, now, { task, report, tasks, fallbacks, rules, until });
}
