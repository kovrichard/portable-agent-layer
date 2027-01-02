/** pal cli progress stale — what PAL closed because nobody returned to it, the limit it learned, and the way back. */

import { nodesWithStatus, type WorkNode } from "../progress/progress-tree";
import { counted } from "../progress/progress-tree-render";
import { closingIsOn } from "../progress/stale-daily";
import { closeStaleItems, takeBackNewestClosing } from "../progress/stale-items";
import { readStale, type StaleProject } from "../progress/stale-pass";
import {
  CLOSING_IS_OFF,
  renderPreview,
  renderStale,
  renderUndoing,
} from "../progress/stale-render";
import { leaf, UsageError } from "../tools/lib/command";
import { SCOPE, scopeFrom } from "./progress-scope";

interface StaleValues {
  scope?: string;
  all?: boolean;
  close?: boolean;
  preview?: boolean;
  undo?: boolean;
  json?: boolean;
}

type ItemsOf = (project: StaleProject) => WorkNode[];

const closedItems: ItemsOf = ({ tree }) => nodesWithStatus(tree, "stale");
const goneItems: ItemsOf = ({ gone }) => gone;

/** The projects asked for, and how many items the others hold. */
function selected(values: StaleValues, itemsOf: ItemsOf) {
  const { limit, projects } = readStale();
  const scope = scopeFrom(values);
  const isShown = (project: StaleProject) =>
    values.all ? itemsOf(project).length > 0 : project.tree.scope === scope;

  return {
    limit,
    shown: projects.filter(isShown),
    othersCount: projects
      .filter((project) => !isShown(project))
      .reduce((sum, project) => sum + itemsOf(project).length, 0),
  };
}

function rows(shown: StaleProject[], itemsOf: ItemsOf) {
  return shown.flatMap((project) =>
    itemsOf(project).map((node) => ({
      scope: project.tree.scope,
      id: node.id,
      title: node.title,
      closedAsStale: node.closedAsStale,
      lastWorkedOn: project.tree.touched.get(node.id) ?? null,
      stoppedAt: node.stoppedAt,
      followUps: node.followUps.length,
    }))
  );
}

const sayingIfOff = (text: string) =>
  closingIsOn() ? text : `${CLOSING_IS_OFF}\n${text}`;

function showClosed(values: StaleValues): number {
  const view = selected(values, closedItems);
  const { limit, shown } = view;
  console.log(
    values.json
      ? JSON.stringify({ limit, closed: rows(shown, closedItems) }, null, 2)
      : sayingIfOff(renderStale(view))
  );

  return 0;
}

function preview(values: StaleValues): number {
  const view = selected(values, goneItems);
  const { limit, shown } = view;
  console.log(
    values.json
      ? JSON.stringify({ limit, wouldClose: rows(shown, goneItems) }, null, 2)
      : sayingIfOff(renderPreview(view))
  );

  return 0;
}

function close(values: StaleValues): number {
  if (!closingIsOn()) {
    console.error(CLOSING_IS_OFF);

    return 1;
  }

  const { items } = closeStaleItems();

  if (!values.json) console.log(`Closed ${counted(items, "item")} as stale now.`);

  return showClosed(values);
}

function undo(values: StaleValues): number {
  const { shown, othersCount } = selected(values, closedItems);
  const undone = takeBackNewestClosing(shown.map(({ tree }) => tree));
  console.log(
    values.json ? JSON.stringify(undone, null, 2) : renderUndoing(undone, othersCount)
  );

  return 0;
}

function cmdStale(values: StaleValues): number {
  const { close: closes, preview: previews, undo: undoes } = values;
  if ([closes, previews, undoes].filter(Boolean).length > 1)
    throw new UsageError("pass one of --close, --preview and --undo at a time");

  if (closes) return close(values);

  if (previews) return preview(values);

  return undoes ? undo(values) : showClosed(values);
}

export const staleLeaf = leaf({
  summary: "What PAL closed because nobody returned to it, and how it chose the limit",
  details:
    "PAL closes an item when its project was worked on for some days and nobody touched the item or anything under it. The limit is learned from every time an item was left alone so far, over all projects, and lies between 5 and 60 such days. What waits on the user, what a session is on, what has an open pull request or a follow-up still due, and what has an open item under it stay open.\n\nClosed as stale is not finished: entering the item, or recording anything on it, brings it back with all its notes. It happens at the first session start of the day; the first time, PAL only says what it would close, and waits until you worked one more full day. pal cli settings set dynamicContext.closeStaleItems false turns it off.",
  options: {
    scope: SCOPE,
    all: { type: "boolean", description: "Every project, not this one alone" },
    preview: {
      type: "boolean",
      description: "Show what the next pass would close; closes nothing",
    },
    undo: {
      type: "boolean",
      description: "Take back the newest pass: its items are open again until worked on",
    },
    close: {
      type: "boolean",
      description: "Close what has gone stale now, in every project",
    },
    json: { type: "boolean", description: "As JSON" },
  },
  run: ({ values }) => cmdStale(values),
});
