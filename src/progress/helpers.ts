/**
 * The subagents that helped with a piece of work, and what they were worth. Part of the
 * progress tree: each record names the item that was active when the helper finished.
 */

import { appendEvent, type LoggedEvent } from "../bronze/events";
import { helperRunsSince } from "../silver/helper-runs";
import { progressSession } from "./progress-session";
import { readTree, scopeOf, type WorkNode } from "./progress-tree";
import { openSessionNode } from "./progress-tree-session-node";

const DAY_MS = 86_400_000;

// 2027-01-01: the ticket drops the helpers when over five real tasks the checkers find nothing
export const TASKS_TO_JUDGE = 5;

export const HELPER_RESULTS = ["kept", "redone", "dropped"] as const;

export interface FinishedHelper {
  role: string;
  job: string;
  result: (typeof HELPER_RESULTS)[number];
  /** Given only for a helper that checked another's work: what it found that the other had missed. */
  findings?: { found: number; serious: number };
}

/** The item it was recorded on; undefined when the event could not be written. */
export function recordHelper(helper: FinishedHelper): WorkNode | undefined {
  const { job, findings, ...fields } = helper;
  const scope = scopeOf(process.cwd());
  const session = progressSession();
  const node = readTree(scope).active ?? openSessionNode(scope, session);
  const written = appendEvent(
    "helper_run",
    { ...fields, ...findings, node },
    { session, content: { job } }
  );

  return written ? readTree(scope).nodes.get(node) : undefined;
}

const isCheck = ({ found }: LoggedEvent) => typeof found === "number";
const tasksOf = (runs: LoggedEvent[]) => new Set(runs.map(({ node }) => node)).size;
const sum = (runs: LoggedEvent[], field: string) =>
  runs.reduce((total, run) => total + Number(run[field] ?? 0), 0);

function rowOf(role: string, runs: LoggedEvent[]) {
  const ended = (as: string) => runs.filter(({ result }) => result === as).length;

  return {
    role,
    used: runs.length,
    kept: ended("kept"),
    redone: ended("redone"),
    dropped: ended("dropped"),
    checks: runs.filter(isCheck).length,
    found: sum(runs, "found"),
    serious: sum(runs, "serious"),
    tokens: sum(runs, "subagentTokens"),
    tokensKnownFor: runs.filter((run) => run.subagentTokens !== undefined).length,
  };
}

function judged(runs: LoggedEvent[]) {
  const tasks = tasksOf(runs.filter(isCheck));
  const foundIn = tasksOf(runs.filter(({ found }) => Number(found) > 0));
  const verdict = foundIn === 0 ? "met" : "not met";

  return { tasks, foundIn, verdict: tasks < TASKS_TO_JUDGE ? "too early" : verdict };
}

/** Every project's helpers, the most used role first; `days` null reads all of them. */
export function helperReport(days: number | null, now: Date = new Date()) {
  const runs = helperRunsSince(new Date(days ? now.getTime() - days * DAY_MS : 0));
  const roles = [...Map.groupBy(runs, ({ role }) => String(role))]
    .map(([role, ofRole]) => rowOf(role, ofRole))
    .sort((a, b) => b.used - a.used || a.role.localeCompare(b.role));

  return { days, roles, killCriterion: judged(runs) };
}

export type HelperReport = ReturnType<typeof helperReport>;
