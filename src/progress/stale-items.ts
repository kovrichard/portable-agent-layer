/**
 * Closes the items of the progress tree nobody returns to, and takes a closing
 * back. Both only add to the log, one line per project, so a reader sees all of a
 * project's closings or none.
 */

import { isAbsolute } from "node:path";
import { appendEvent as appendBronzeEvent, logQuietly } from "../bronze/events";
import { progressSession } from "./progress-session";
import { appendEvent, nodesWithStatus } from "./progress-tree";
import type { ScopeTree, WorkNode } from "./progress-tree-types";
import type { StaleLimit } from "./stale-limit";
import { readStale, type StaleOptions, type StalePass } from "./stale-pass";

type Change = "announced" | "closed" | "undone";

/** A pass is PAL's own act; taking a closing back is the user's. */
function audit(
  change: Change,
  scope: string | null,
  items: unknown[],
  session: string | undefined,
  limit?: StaleLimit
): void {
  const numbers = limit && {
    afterDays: limit.days,
    leftAlone: limit.leftAlone,
    returned: limit.returned,
  };
  logQuietly("work_stale", () =>
    appendBronzeEvent(
      "work_stale",
      { change, items: items.length, ...numbers },
      {
        session: session ?? null,
        project: scope === null || isAbsolute(scope) ? null : scope,
        content: { scope, items },
        ...(change !== "undone" && { attribution: { authority: "agent" } }),
      }
    )
  );
}

export interface StaleCount {
  items: number;
  projects: number;
}

function countGone({ projects }: StalePass): StaleCount {
  const withGone = projects.filter(({ gone }) => gone.length > 0);

  return {
    items: withGone.reduce((sum, { gone }) => sum + gone.length, 0),
    projects: withGone.length,
  };
}

export function closeStaleItems(
  options: StaleOptions = {},
  pass: StalePass = readStale(options)
): StaleCount {
  const { file, now = new Date(), session = progressSession() } = options;

  for (const { tree, gone } of pass.projects) {
    if (!gone.length) continue;
    const items = gone.map((node) => ({
      node: node.id,
      touched: tree.touched.get(node.id) ?? node.opened,
    }));
    appendEvent(
      tree.scope,
      "",
      "stale",
      { after: pass.limit.days, items },
      file,
      now,
      session
    );
    audit("closed", tree.scope, items, session, pass.limit);
  }

  return countGone(pass);
}

/** Records what the next pass would close, and closes nothing. Null when that is nothing. */
export function announceStaleItems(
  options: StaleOptions,
  pass: StalePass
): StaleCount | null {
  const count = countGone(pass);
  if (!count.items) return null;
  const items = pass.projects.flatMap(({ tree, gone }) =>
    gone.map((node) => ({ scope: tree.scope, node: node.id }))
  );
  audit("announced", null, items, options.session ?? progressSession(), pass.limit);

  return count;
}

export interface StaleUndoing extends StaleCount {
  closedOn: string;
  stillClosed: number;
}

const closedIn = (trees: ScopeTree[]): WorkNode[] =>
  trees.flatMap((tree) => nodesWithStatus(tree, "stale"));

/** A pass gives all its closings one time, by which the newest one is told apart. */
export function takeBackNewestClosing(
  trees: ScopeTree[],
  options: StaleOptions = {}
): StaleUndoing | null {
  const { file, now = new Date(), session = progressSession() } = options;
  const closed = closedIn(trees);
  const newest = closed
    .map((node) => node.closedAsStale ?? "")
    .sort()
    .at(-1);
  if (!newest) return null;
  const ofNewest = trees
    .map(({ scope, nodes }) => ({
      scope,
      items: [...nodes.values()]
        .filter((node) => node.closedAsStale === newest)
        .map((node) => node.id),
    }))
    .filter(({ items }) => items.length > 0);

  for (const { scope, items } of ofNewest) {
    appendEvent(scope, "", "stale-undone", { pass: newest, items }, file, now, session);
    audit("undone", scope, items, session);
  }

  const items = ofNewest.reduce((sum, project) => sum + project.items.length, 0);

  return {
    closedOn: newest.slice(0, 10),
    items,
    projects: ofNewest.length,
    stillClosed: closed.length - items,
  };
}
