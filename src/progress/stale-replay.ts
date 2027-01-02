/** What a closing as stale does to the tree, unless it was taken back. A line another PAL wrote oddly is read past. */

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

/** A session that held the item keeps holding it, so its next record brings the item back. */
export function closeAsStale(
  tree: ScopeTree,
  event: Extract<WorkEvent, { type: "stale" }>,
  takenBack: Set<string>
): void {
  for (const { node: id, touched } of listIn(event).filter(isStaleItem)) {
    const node = tree.nodes.get(id);
    if (!node || node.keptOpen || !CLOSABLE.has(node.status)) continue;

    if ((tree.touched.get(id) ?? "") > touched) continue;

    if (takenBack.has(closingOf(event.ts, id))) {
      node.keptOpen = true;
      continue;
    }

    node.status = "stale";
    node.closedAsStale = event.ts;
  }
}
