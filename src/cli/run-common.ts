/** What every `pal cli timebox / unattended / minimum` command needs: the run here, and plain refusals. */

import { progressSession } from "../progress/progress-session";
import { scopeOf } from "../progress/progress-tree";
import { type Run, type RunKind, readRun } from "../safety/run-mode";
import { UsageError } from "../tools/lib/command";

export const currentScope = (): string => scopeOf(process.cwd());

export function runOf(kind: RunKind): Run | null {
  const run = readRun(currentScope());

  return run?.kind === kind ? run : null;
}

export function noRun(kind: RunKind): number {
  console.error(`No ${kind} run in ${currentScope()}.`);

  return 1;
}

/** A run that outlives its session (a restart after a crash) keeps every session it worked in. */
export function withCurrentSession(run: Run): Run {
  const session = progressSession();
  const sessions = run.sessions ?? [];
  if (!session || sessions.includes(session)) return run;

  return { ...run, sessions: [...sessions, session] };
}

export function required(value: string | undefined, flag: string): string {
  if (!value?.trim()) throw new UsageError(`give ${flag}`);

  return value;
}

export function refuseFor(problem: string | null): void {
  if (problem) throw new UsageError(problem);
}
