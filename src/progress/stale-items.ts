/**
 * Closes the items of the progress tree nobody returns to. It runs at the first
 * session start of the day, over every project, and only adds to the log: an item
 * comes back with all its notes as soon as someone works on it again.
 */

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { appendEvent as appendBronzeEvent, logQuietly } from "../bronze/events";
import { logError } from "../core/log";
import { stateDir } from "../core/paths";
import { progressSession } from "./progress-session";
import { activeElsewhere, appendEvent, buildTree, readEvents } from "./progress-tree";
import { withAncestors } from "./progress-tree-touch";
import type { ScopeTree, StaleItem, WorkEvent, WorkNode } from "./progress-tree-types";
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

interface Project {
  scope: string;
  events: WorkEvent[];
  days: string[];
}

function projectsIn(events: WorkEvent[]): Project[] {
  const byScope = new Map<string, WorkEvent[]>();

  for (const event of events) {
    const held = byScope.get(event.scope);
    if (held) held.push(event);
    else byScope.set(event.scope, [event]);
  }

  return [...byScope].map(([scope, own]) => ({
    scope,
    events: own,
    days: workedDays(own),
  }));
}

function limitOver(projects: Project[]): StaleLimit {
  return staleLimit(
    projects.flatMap(({ events, days }) => stretchesLeftAlone(events, days))
  );
}

/** The limit the user's own habits give now, and every project's tree. */
export function readStale(
  events: WorkEvent[] = readEvents(),
  session: string | undefined = progressSession()
): { limit: StaleLimit; trees: ScopeTree[] } {
  const projects = projectsIn(events);

  return {
    limit: limitOver(projects),
    trees: projects.map(({ scope, events: own }) => buildTree(scope, own, session)),
  };
}

function itemsInUse(tree: ScopeTree, now: Date): Set<string> {
  const elsewhere = activeElsewhere(tree, now).map((node) => node.id);

  return new Set(tree.active ? [...elsewhere, tree.active] : elsewhere);
}

/** What nobody came back to for `limit` worked days, leaving out what waits on the user, what a session is on, and everything above an item that stays open. */
function goneStale(
  tree: ScopeTree,
  days: string[],
  limit: number,
  now: Date
): WorkNode[] {
  const inUse = itemsInUse(tree, now);
  const isStale = (node: WorkNode) =>
    node.status !== "waiting" &&
    !inUse.has(node.id) &&
    daysAfter(days, tree.touched.get(node.id) ?? node.opened) >= limit;
  const unfinished = [...tree.nodes.values()].filter(
    (node) => node.status !== "done" && node.status !== "stale"
  );
  const staysOpen = new Set(
    unfinished
      .filter((node) => !isStale(node))
      .flatMap((node) => withAncestors(tree, node))
      .map((node) => node.id)
  );

  return unfinished.filter((node) => !staysOpen.has(node.id));
}

function recordInBronze(
  scope: string,
  items: StaleItem[],
  limit: StaleLimit,
  session: string | undefined
): void {
  logQuietly("work_stale", () =>
    appendBronzeEvent(
      "work_stale",
      {
        items: items.length,
        afterDays: limit.days,
        leftAlone: limit.leftAlone,
        returned: limit.returned,
      },
      {
        session: session ?? null,
        project: isAbsolute(scope) ? null : scope,
        attribution: { authority: "agent" },
        content: { scope, items },
      }
    )
  );
}

export interface StaleClosing {
  limit: StaleLimit;
  closed: number;
}

/** Each project's closings are one line of its log, so a reader sees all of them or none. */
export function closeStaleItems(options: StaleOptions = {}): StaleClosing {
  const { file, now = new Date(), session = progressSession() } = options;
  const projects = projectsIn(readEvents(file));
  const limit = limitOver(projects);
  let closed = 0;

  for (const { scope, events, days } of projects) {
    const tree = buildTree(scope, events, session);
    const items = goneStale(tree, days, limit.days, now).map((node) => ({
      node: node.id,
      touched: tree.touched.get(node.id) ?? node.opened,
    }));
    if (!items.length) continue;
    appendEvent(scope, "", "stale", { after: limit.days, items }, file, now, session);
    recordInBronze(scope, items, limit, session);
    closed += items.length;
  }

  return { limit, closed };
}

const claimsDir = () => resolve(stateDir(), "stale-work", "days");

/** One file per day, which only one process can create, so two sessions starting at once never both close. */
function claimDay(day: string): boolean {
  const dir = claimsDir();
  mkdirSync(dir, { recursive: true });

  try {
    writeFileSync(resolve(dir, day), "", { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw err;
  }

  for (const earlier of readdirSync(dir).filter((name) => name < day))
    rmSync(resolve(dir, earlier), { force: true });

  return true;
}

/** An item can only go stale when its project gains a worked day, so once a day is enough. */
export function closeStaleItemsOncePerDay(options: StaleOptions = {}): void {
  const now = options.now ?? new Date();

  try {
    if (claimDay(now.toISOString().slice(0, 10))) closeStaleItems({ ...options, now });
  } catch (err) {
    logError("progress:stale", err);
  }
}
