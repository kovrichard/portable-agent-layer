/** How `pal cli progress stale` explains itself: the limit, the numbers behind it, and what was closed. */

import { nodesWithStatus } from "./progress-tree";
import { counted, label, stoppedClause } from "./progress-tree-render";
import type { ScopeTree, WorkNode } from "./progress-tree-types";
import { LONGEST_LIMIT, type StaleLimit } from "./stale-limit";

const percent = (share: number) => `${(100 * share).toFixed(1)}%`;

function reasonFor({ days, leftAlone, returned, chance }: StaleLimit): string {
  if (days === LONGEST_LIMIT)
    return `it is the longest PAL waits, because after no shorter wait the chance of a return was below 5% so far (items left alone for ${days} or more such days: ${leftAlone}, returned to: ${returned}).`;

  return `of the ${counted(leftAlone, "time")} an item was left alone for ${days} or more such days, someone came back ${counted(returned, "time")}, which puts the chance of a return at ${percent(chance)}, and this is the first wait that brings it below 5%.`;
}

function renderLimit(limit: StaleLimit): string[] {
  return [
    `PAL closes an item as stale after ${limit.days} days on which its project was worked on and nobody touched the item or anything under it.`,
    `Why ${limit.days}: ${reasonFor(limit)}`,
  ];
}

const dayOf = (ts: string | null | undefined) => (ts ?? "").slice(0, 10);

function staleRow(tree: ScopeTree, node: WorkNode): string {
  return `- ${label(node)} (closed ${dayOf(node.closedAsStale)}, last worked on ${dayOf(tree.touched.get(node.id))})${stoppedClause(node)}`;
}

function newestClosingFirst(a: WorkNode, b: WorkNode): number {
  return (b.closedAsStale ?? "").localeCompare(a.closedAsStale ?? "");
}

function closedIn(tree: ScopeTree): string[] {
  const closed = nodesWithStatus(tree, "stale").sort(newestClosingFirst);
  if (!closed.length) return [`Nothing is closed as stale in ${tree.scope}.`];

  return [
    `Closed as stale in ${tree.scope}: ${closed.length}`,
    ...closed.map((node) => staleRow(tree, node)),
    `Bring one back with all its notes: pal cli progress enter <id> --scope ${tree.scope}`,
  ];
}

function elsewhere(trees: ScopeTree[]): string[] {
  const closed = trees.reduce(
    (sum, tree) => sum + nodesWithStatus(tree, "stale").length,
    0
  );

  return closed
    ? [`${counted(closed, "more item")} in other projects: pal cli progress stale --all`]
    : [];
}

export function renderStale(
  limit: StaleLimit,
  shown: ScopeTree[],
  others: ScopeTree[] = []
): string {
  const closed = shown.length
    ? shown.flatMap(closedIn)
    : ["Nothing is closed as stale here."];

  return [...renderLimit(limit), ...closed, ...elsewhere(others)].join("\n");
}
