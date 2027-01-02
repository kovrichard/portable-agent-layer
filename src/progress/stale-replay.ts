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

const closingOf = (pass: string, node: unknown) => `${pass} ${node}`;

/** Read before the replay, so an undo wins over the pass it names whichever of the two clocks ran ahead. */
export function closingsTakenBack(events: WorkEvent[]): Set<string> {
  return new Set(
    events.flatMap((event) =>
      event.type === "stale-undone"
        ? listIn(event).map((node) => closingOf(event.pass, node))
        : []
    )
  );
}

function keepOpen(tree: ScopeTree, node: WorkNode): void {
  if (node.status === "stale") bringBack(tree, node);
  node.keptOpen = true;
}

/** Another machine's pass may have closed the same item, so an undo also opens what is closed when it is replayed. */
export function takeBackStale(
  tree: ScopeTree,
  event: Extract<WorkEvent, { type: "stale-undone" }>
): void {
  for (const id of listIn(event)) {
    const node = tree.nodes.get(String(id));
    if (node?.status === "stale") keepOpen(tree, node);
  }
}

/** A session that held the item keeps holding it, so its next record brings the item back. */
export function closeAsStale(
  tree: ScopeTree,
  event: Extract<WorkEvent, { type: "stale" }>,
  takenBack: Set<string>
): void {
  for (const { node: id, touched } of listIn(event).filter(isStaleItem)) {
    const node = tree.nodes.get(id);
    if (!node || (tree.touched.get(id) ?? "") > touched) continue;

    if (takenBack.has(closingOf(event.ts, id))) {
      keepOpen(tree, node);
      continue;
    }

    if (node.keptOpen || !CLOSABLE.has(node.status)) continue;
    node.status = "stale";
    node.closedAsStale = event.ts;
  }
}
