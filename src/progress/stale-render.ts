/** How PAL explains closing stale items: the limit and its numbers, what was or would be closed, and what was taken back. */

import { nodesWithStatus } from "./progress-tree";
import { counted, label, stoppedClause } from "./progress-tree-render";
import type { ScopeTree, WorkNode } from "./progress-tree-types";
import { CLOSING_SETTING } from "./stale-daily";
import type { StaleCount, StaleUndoing } from "./stale-items";
import { LONGEST_LIMIT, type StaleLimit } from "./stale-limit";
import type { StaleProject } from "./stale-pass";

const setClosing = (on: boolean) =>
  `pal cli settings set dynamicContext.${CLOSING_SETTING} ${on}`;

export const CLOSING_IS_OFF = `Closing is turned off: ${setClosing(true)} turns it on.`;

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
  const facts = [
    node.closedAsStale && `closed ${dayOf(node.closedAsStale)}`,
    `last worked on ${dayOf(tree.touched.get(node.id))}`,
    node.followUps.length > 0 && counted(node.followUps.length, "follow-up"),
  ].filter(Boolean);

  return `- ${label(node)} (${facts.join(", ")})${stoppedClause(node)}`;
}

function newestClosingFirst(a: WorkNode, b: WorkNode): number {
  return (b.closedAsStale ?? "").localeCompare(a.closedAsStale ?? "");
}

function closedIn({ tree }: StaleProject): string[] {
  const closed = nodesWithStatus(tree, "stale").sort(newestClosingFirst);
  if (!closed.length) return [`Nothing is closed as stale in ${tree.scope}.`];

  return [
    `Closed as stale in ${tree.scope}: ${closed.length}`,
    ...closed.map((node) => staleRow(tree, node)),
    `Bring one back with all its notes: pal cli progress enter <id> --scope ${tree.scope}`,
  ];
}

function wouldCloseIn({ tree, gone }: StaleProject): string[] {
  if (!gone.length) return [`The next pass would close nothing in ${tree.scope}.`];

  return [
    `The next pass would close in ${tree.scope}: ${gone.length}`,
    ...gone.map((node) => staleRow(tree, node)),
  ];
}

interface Shown {
  limit: StaleLimit;
  shown: StaleProject[];
  othersCount: number;
}

function elsewhere(count: number, command: string): string[] {
  return count
    ? [`${counted(count, "more item")} in other projects: ${command} --all`]
    : [];
}

export function renderStale({ limit, shown, othersCount }: Shown): string {
  const closed = shown.length
    ? shown.flatMap(closedIn)
    : ["Nothing is closed as stale here."];

  return [
    ...renderLimit(limit),
    ...closed,
    ...elsewhere(othersCount, "pal cli progress stale"),
  ].join("\n");
}

export function renderPreview({ limit, shown, othersCount }: Shown): string {
  const next = shown.length
    ? shown.flatMap(wouldCloseIn)
    : ["The next pass would close nothing here."];

  return [
    ...renderLimit(limit),
    ...next,
    ...elsewhere(othersCount, "pal cli progress stale --preview"),
  ].join("\n");
}

export function renderAnnouncement({ items, projects }: StaleCount): string {
  return `PAL will close items nobody comes back to: ${counted(items, "item")} in ${counted(projects, "project")} as of now. Nothing is closed yet, and nothing will be before the user has worked one more full day after this one. Tell the user once: pal cli progress stale --preview --all shows them, ${setClosing(false)} turns it off.`;
}

function whatWasTakenBack(undone: StaleUndoing | null): string {
  if (!undone) return "Nothing is closed as stale here, so nothing to take back.";
  const { closedOn, items, stillClosed } = undone;
  const [are, they, them] =
    items === 1 ? ["is", "it was", "it"] : ["are", "they were", "them"];
  const rest = stillClosed
    ? `\n${counted(stillClosed, "item")} from earlier passes ${stillClosed === 1 ? "is" : "are"} still closed; the same command takes back the one before.`
    : "";

  return `Took back the closing of ${closedOn}: ${counted(items, "item")} ${are} open again as ${they}, and ${items === 1 ? "stays" : "stay"} open until someone works on ${them}.${rest}`;
}

export function renderUndoing(undone: StaleUndoing | null, othersCount: number): string {
  return [
    whatWasTakenBack(undone),
    ...elsewhere(othersCount, "pal cli progress stale --undo"),
  ].join("\n");
}
