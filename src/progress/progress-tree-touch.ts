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

function bringBack(tree: ScopeTree, node: WorkNode): void {
  node.status = isHeld(tree, node) ? "active" : "parked";
  node.closedAsStale = null;
}

/** Work on an item is work on everything it sits under, so none of them stays closed as stale. */
export function touch(tree: ScopeTree, node: WorkNode, ts: string): void {
  for (const item of withAncestors(tree, node)) {
    tree.touched.set(item.id, ts);

    if (item.status === "stale") bringBack(tree, item);
  }
}

const CLOSABLE: ReadonlySet<WorkNode["status"]> = new Set(["active", "parked"]);

/** A session that held the item keeps holding it, so its next record brings the item back. */
export function closeAsStale(
  tree: ScopeTree,
  event: Extract<WorkEvent, { type: "stale" }>
): void {
  for (const { node: id, touched } of event.items) {
    const node = tree.nodes.get(id);
    if (!node || !CLOSABLE.has(node.status)) continue;

    if ((tree.touched.get(id) ?? "") > touched) continue;
    node.status = "stale";
    node.closedAsStale = event.ts;
  }
}
