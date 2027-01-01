/** pal cli progress stale — what PAL closed because nobody returned to it, and the limit it learned. */

import { nodesWithStatus, type ScopeTree } from "../progress/progress-tree";
import { counted } from "../progress/progress-tree-render";
import { closeStaleItems, readStale } from "../progress/stale-items";
import { renderStale } from "../progress/stale-render";
import { leaf } from "../tools/lib/command";
import { SCOPE, scopeFrom } from "./progress-scope";

interface StaleValues {
  scope?: string;
  all?: boolean;
  close?: boolean;
  json?: boolean;
}

const hasStale = (tree: ScopeTree) => nodesWithStatus(tree, "stale").length > 0;

function closedRows(tree: ScopeTree) {
  return nodesWithStatus(tree, "stale").map((node) => ({
    scope: tree.scope,
    id: node.id,
    title: node.title,
    closedAsStale: node.closedAsStale,
    lastWorkedOn: tree.touched.get(node.id) ?? null,
    stoppedAt: node.stoppedAt,
  }));
}

function cmdStale(values: StaleValues): number {
  if (values.close && !values.json)
    console.log(`Closed ${counted(closeStaleItems().closed, "item")} as stale now.`);
  else if (values.close) closeStaleItems();
  const { limit, trees } = readStale();
  const scope = scopeFrom(values);
  const isShown = (tree: ScopeTree) =>
    values.all ? hasStale(tree) : tree.scope === scope;
  const shown = trees.filter(isShown);

  console.log(
    values.json
      ? JSON.stringify({ limit, closed: shown.flatMap(closedRows) }, null, 2)
      : renderStale(
          limit,
          shown,
          trees.filter((tree) => !isShown(tree))
        )
  );

  return 0;
}

export const staleLeaf = leaf({
  summary: "What PAL closed because nobody returned to it, and how it chose the limit",
  details:
    "PAL closes an item when its project was worked on for some days and nobody touched the item or anything under it. The limit is learned from every time an item was left alone so far, over all projects, and lies between 5 and 60 such days. What waits on the user, what a session is on, and what has an open item under it stay open.\n\nClosed as stale is not finished: entering the item, or recording anything on it, brings it back with all its notes. It happens at the first session start of the day.",
  options: {
    scope: SCOPE,
    all: { type: "boolean", description: "Show every project's closed items" },
    close: {
      type: "boolean",
      description: "Close what has gone stale now, not at the next day's first session",
    },
    json: { type: "boolean", description: "As JSON" },
  },
  run: ({ values }) => cmdStale(values),
});
