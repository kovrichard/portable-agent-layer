/**
 * Who touched what in the progress tree: which events are someone's work, which
 * items one of them reaches, and how an item closed as stale comes back.
 */

import type { ScopeTree, WorkEvent, WorkNode } from "./progress-tree-types";

const SOMEONES_WORK: ReadonlySet<WorkEvent["type"]> = new Set([
  "open",
  "enter",
  "park",
  "wait",
  "done",
  "stopped",
  "decide",
  "attach",
  "follow-up",
]);

/** PAL writes the rest by itself, and the note a session's end leaves. */
export function isSomeonesWork(event: WorkEvent): boolean {
  return SOMEONES_WORK.has(event.type) && !(event.type === "stopped" && event.auto);
}

/** The node and everything it sits under, nearest first. */
export function withAncestors(tree: ScopeTree, node: WorkNode): WorkNode[] {
  const line: WorkNode[] = [];

  for (
    let at: WorkNode | undefined = node;
    at;
    at = at.parent ? tree.nodes.get(at.parent) : undefined
  )
    line.push(at);

  return line;
}

export function isHeld(tree: ScopeTree, node: WorkNode): boolean {
  return [...tree.lanes.values()].includes(node.id);
}

/** As it would be now had it never been closed. */
export function bringBack(tree: ScopeTree, node: WorkNode): void {
  node.status = isHeld(tree, node) ? "active" : "parked";
  node.closedAsStale = null;
}

/** From `ts` on the item and what it sits under are left alone anew, so none of them stays closed as stale. */
export function startLeftAlone(tree: ScopeTree, node: WorkNode, ts: string): void {
  for (const item of withAncestors(tree, node)) {
    tree.touched.set(item.id, ts);

    if (item.status === "stale") bringBack(tree, item);
  }
}

/** Work on an item is work on everything it sits under. */
export function touch(tree: ScopeTree, node: WorkNode, ts: string): void {
  startLeftAlone(tree, node, ts);

  for (const item of withAncestors(tree, node)) item.keptOpen = false;
}
