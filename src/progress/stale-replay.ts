/** What a closing as stale, and taking one back, do to the tree. A line another PAL wrote oddly is read past. */

import { bringBack } from "./progress-tree-touch";
import type { ScopeTree, StaleItem, WorkEvent, WorkNode } from "./progress-tree-types";

const CLOSABLE: ReadonlySet<WorkNode["status"]> = new Set(["active", "parked"]);

function listIn(event: { items?: unknown }): unknown[] {
  return Array.isArray(event.items) ? event.items : [];
}

function isStaleItem(item: unknown): item is StaleItem {
  const { node, touched } = (item ?? {}) as Partial<StaleItem>;

  return typeof node === "string" && typeof touched === "string";
}

/** A session that held the item keeps holding it, so its next record brings the item back. */
function close(tree: ScopeTree, { node: id, touched }: StaleItem, ts: string): void {
  const node = tree.nodes.get(id);
  if (!node || node.keptOpen || !CLOSABLE.has(node.status)) return;

  if ((tree.touched.get(id) ?? "") > touched) return;
  node.status = "stale";
  node.closedAsStale = ts;
}

function takeBack(tree: ScopeTree, id: unknown): void {
  const node = typeof id === "string" ? tree.nodes.get(id) : undefined;
  if (node?.status !== "stale") return;
  bringBack(tree, node);
  node.keptOpen = true;
}

/** True when the event was one of these two. */
export function replayStale(tree: ScopeTree, event: WorkEvent): boolean {
  if (event.type === "stale") {
    for (const item of listIn(event).filter(isStaleItem)) close(tree, item, event.ts);

    return true;
  }

  if (event.type !== "stale-undone") return false;

  for (const id of listIn(event)) takeBack(tree, id);

  return true;
}
