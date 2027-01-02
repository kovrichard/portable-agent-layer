/** What a closing pass would close now, in every project, and the limit it goes by. Reads only. */

import { progressSession } from "./progress-session";
import { activeElsewhere, buildTree, readEvents } from "./progress-tree";
import { unsettledPrRefs } from "./progress-tree-prs";
import { withAncestors } from "./progress-tree-touch";
import type { ScopeTree, WorkEvent, WorkNode } from "./progress-tree-types";
import {
  daysAfter,
  type StaleLimit,
  staleLimit,
  stretchesLeftAlone,
  workedDays,
} from "./stale-limit";

export interface StaleOptions {
  file?: string;
  now?: Date;
  session?: string;
}

/** A project's tree as it stands, and the items nobody came back to. */
export interface StaleProject {
  tree: ScopeTree;
  gone: WorkNode[];
}

export interface StalePass {
  limit: StaleLimit;
  projects: StaleProject[];
  everClosed: boolean;
}

interface ProjectLog {
  scope: string;
  events: WorkEvent[];
  past: WorkEvent[];
  days: string[];
}

const dayOf = (at: Date) => at.toISOString().slice(0, 10);

function projectsIn(events: WorkEvent[], today: string): ProjectLog[] {
  const byScope = new Map<string, WorkEvent[]>();

  for (const event of events) {
    const held = byScope.get(event.scope);
    if (held) held.push(event);
    else byScope.set(event.scope, [event]);
  }

  return [...byScope].map(([scope, own]) => {
    const past = own.filter((event) => event.ts.slice(0, 10) <= today);

    return { scope, events: own, past, days: workedDays(past) };
  });
}

/** The day a due names; null for "next week" and for a day no calendar has. */
function dayDue(due: string | undefined): string | null {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(due ?? "")?.[0];
  const at = new Date(`${day}T00:00:00Z`);

  return day && !Number.isNaN(at.getTime()) && dayOf(at) === day ? day : null;
}

function hasFollowUpAhead(node: WorkNode, today: string): boolean {
  return node.followUps.some(({ due }) => (dayDue(due) ?? "") >= today);
}

function itemsInUse(tree: ScopeTree, now: Date): Set<string> {
  const elsewhere = activeElsewhere(tree, now).map((node) => node.id);

  return new Set(tree.active ? [...elsewhere, tree.active] : elsewhere);
}

/** Why an item stays open however long it is left alone. */
function staysOpenAnyway(node: WorkNode, inUse: Set<string>, today: string): boolean {
  return (
    node.status === "waiting" ||
    node.keptOpen ||
    inUse.has(node.id) ||
    unsettledPrRefs(node).length > 0 ||
    hasFollowUpAhead(node, today)
  );
}

/** What nobody came back to for `limit` worked days, leaving out everything an item that stays open sits under. */
function goneStale(
  tree: ScopeTree,
  days: string[],
  limit: number,
  now: Date
): WorkNode[] {
  const inUse = itemsInUse(tree, now);
  const today = dayOf(now);
  const unfinished = [...tree.nodes.values()].filter(
    (node) => node.status !== "done" && node.status !== "stale"
  );
  const staysOpen = new Set(
    unfinished
      .filter(
        (node) =>
          staysOpenAnyway(node, inUse, today) ||
          daysAfter(days, tree.touched.get(node.id) ?? node.opened) < limit
      )
      .flatMap((node) => withAncestors(tree, node))
      .map((node) => node.id)
  );

  return unfinished.filter((node) => !staysOpen.has(node.id));
}

export function readStale(options: StaleOptions = {}): StalePass {
  const { file, now = new Date(), session = progressSession() } = options;
  const events = readEvents(file);
  const logs = projectsIn(events, dayOf(now));
  const limit = staleLimit(
    logs.flatMap(({ past, days }) => stretchesLeftAlone(past, days))
  );
  const projects = logs.map(({ scope, events: own, days }) => {
    const tree = buildTree(scope, own, session);

    return { tree, gone: goneStale(tree, days, limit.days, now) };
  });

  return {
    limit,
    projects,
    everClosed: events.some((event) => event.type === "stale"),
  };
}
