/**
 * The subagents that helped with a piece of work, and what they were worth. Part of the
 * progress tree: each record names the item it helped with and the task that item is in.
 */

import { appendEvent, type LoggedEvent } from "../bronze/events";
import { helperRuns } from "../silver/helper-runs";
import { progressSession } from "./progress-session";
import {
  buildTree,
  readEvents,
  type ScopeTree,
  scopeOf,
  type WorkNode,
} from "./progress-tree";

const DAY_MS = 86_400_000;

// 2027-01-01: the ticket's bar: checkers go when over five real tasks they find nothing
export const TASKS_TO_JUDGE = 5;

export const HELPER_RESULTS = ["kept", "redone", "dropped"] as const;

export interface FinishedHelper {
  role: string;
  job: string;
  result: (typeof HELPER_RESULTS)[number];
  /** Given only for a helper that checked another's work: what it found that the other had missed. */
  findings?: { found: number; serious: number };
}

/** The active item, or the one this session worked on last, finished or not. */
function itemWorkedOn(session: string | undefined): { tree: ScopeTree; item?: WorkNode } {
  const scope = scopeOf(process.cwd());
  const events = readEvents();
  const tree = buildTree(scope, events, session);
  const last = events.findLast(
    (event) =>
      event.scope === scope &&
      event.session === session &&
      event.type !== "pr-settled" &&
      tree.nodes.has(event.node)
  );

  return { tree, item: tree.nodes.get(tree.active ?? last?.node ?? "") };
}

function topmost(tree: ScopeTree, item: WorkNode): WorkNode {
  const parent = tree.nodes.get(item.parent ?? "");

  return parent ? topmost(tree, parent) : item;
}

/** The record's event id and the item it is on, if the session has one; null when it could not be written. */
export function recordHelper(
  helper: FinishedHelper
): { id: string; item?: WorkNode } | null {
  const { job, findings, ...fields } = helper;
  const session = progressSession();
  const { tree, item } = itemWorkedOn(session);
  const place = { node: item?.id ?? null, task: item ? topmost(tree, item).id : null };
  const id = appendEvent(
    "helper_run",
    { ...fields, ...findings, ...place },
    { session, content: { job } }
  );

  return id === null ? null : { id, item };
}

const isCheck = ({ found }: LoggedEvent) => typeof found === "number";
const taskOf = ({ task, session }: LoggedEvent) => String(task ?? session);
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
    tokensKnownFor: runs.filter((run) => typeof run.subagentTokens === "number").length,
  };
}

/** Only the newest tasks decide, so one old finding does not keep checkers forever. */
function judged(runs: LoggedEvent[]) {
  const newestFirst = runs.filter(isCheck).toReversed();
  const judgedTasks = [...Map.groupBy(newestFirst, taskOf).values()].slice(
    0,
    TASKS_TO_JUDGE
  );
  const tasks = judgedTasks.length;
  const foundIn = judgedTasks.filter((checks) => sum(checks, "found") > 0).length;
  const verdict = foundIn === 0 ? "met" : "not met";

  return { tasks, foundIn, verdict: tasks < TASKS_TO_JUDGE ? "too early" : verdict };
}

/** Every project's helpers of the last `days`, or all when null, the most used role first. */
export function helperReport(days: number | null, now: Date = new Date()) {
  const runs = helperRuns();
  const from = days === null ? 0 : Math.max(0, now.getTime() - days * DAY_MS);
  const inWindow = runs.filter(({ ts }) => Date.parse(ts) >= from);
  const roles = [...Map.groupBy(inWindow, ({ role }) => String(role))]
    .map(([role, ofRole]) => rowOf(role, ofRole))
    .sort((a, b) => b.used - a.used || a.role.localeCompare(b.role));

  return { days, roles, killCriterion: judged(runs) };
}

export type HelperReport = ReturnType<typeof helperReport>;
