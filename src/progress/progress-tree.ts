/**
 * The progress tree: what the user is working on, what is parked and where each
 * piece of work stopped, kept as an append-only event log so a compaction, a
 * new session or a detour never loses it. The tree is derived on every read;
 * nothing but the events is stored.
 */

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeDir } from "../bronze/bronze";
import { mainCheckoutOf } from "./main-checkout";
import { sameArtifact } from "./progress-artifact-match";
import { progressSession } from "./progress-session";
import { isHeld, isSomeonesWork, startLeftAlone, touch } from "./progress-tree-touch";
import type {
  ArtifactKind,
  EventPayload,
  NodeArtifact,
  NodeStatus,
  ScopeTree,
  WorkEvent,
  WorkNode,
} from "./progress-tree-types";
import { projectAliases } from "./project-aliases";
import { readAllProjects, resolveProjectFromCwd } from "./projects";
import { closeAsStale, closingsTakenBack, takeBackStale } from "./stale-replay";

export {
  ARTIFACT_KINDS,
  type ArtifactKind,
  type NodeStatus,
  type ScopeTree,
  type SettledPr,
  type WorkEvent,
  type WorkNode,
} from "./progress-tree-types";

export const PROJECT_ROOT = "root";

const IDLE_AFTER_MS = 2 * 60 * 60 * 1000;

function progressTreeFile(): string {
  return resolve(storeDir("progress-tree"), "events.jsonl");
}

/** A registered project is its own scope wherever in it the agent stands; anything else is its folder. */
/** One session's nodes stay in one scope, whichever worktree of the project it worked in. */
export function scopeOf(cwd: string): string {
  const checkout = mainCheckoutOf(cwd);

  return resolveProjectFromCwd(checkout, readAllProjects())?.name ?? checkout;
}

export function newNodeId(
  now: number = Date.now(),
  random: () => number = Math.random
): string {
  return now.toString(36).slice(-5) + random().toString(36).slice(2, 5);
}

function parseLine(line: string): WorkEvent[] {
  try {
    return [JSON.parse(line) as WorkEvent];
  } catch {
    return [];
  }
}

/** A line keeps the scope it was written under; a renamed project reads it under its new name. */
function underCurrentNames(events: WorkEvent[]): WorkEvent[] {
  const aliases = projectAliases();
  if (aliases.size === 0) return events;

  return events.map((event) => {
    const scope = aliases.get(event.scope);

    return scope ? { ...event, scope } : event;
  });
}

/** Ordered by time, so the union an import merges in replays the same as one machine's log. */
export function readEvents(file: string = progressTreeFile()): WorkEvent[] {
  if (!existsSync(file)) return [];
  const events = readFileSync(file, "utf-8")
    .split("\n")
    .filter((line) => line.trim())
    .flatMap(parseLine)
    .sort((a, b) => a.ts.localeCompare(b.ts));

  return underCurrentNames(events);
}

export function appendEvent<T extends WorkEvent["type"]>(
  scope: string,
  node: string,
  type: T,
  payload: EventPayload<T>,
  file: string = progressTreeFile(),
  now: Date = new Date(),
  session: string | undefined = progressSession()
): WorkEvent {
  const event = {
    id: newNodeId(now.getTime()),
    ts: now.toISOString(),
    scope,
    node,
    ...(session && { session }),
    type,
    ...payload,
  } as WorkEvent;
  appendFileSync(file, `${JSON.stringify(event)}\n`, "utf-8");

  return event;
}

function addArtifact(node: WorkNode, artifact: NodeArtifact): void {
  const known = node.artifacts.find((a) => sameArtifact(a, artifact));
  if (!known) node.artifacts.push(artifact);
  else known.label ??= artifact.label;
}

export function attachOnce(
  scope: string,
  node: WorkNode,
  artifact: { kind: ArtifactKind; ref: string; label?: string },
  file: string = progressTreeFile(),
  now: Date = new Date(),
  session: string | undefined = progressSession()
): boolean {
  if (node.artifacts.some((a) => sameArtifact(a, artifact))) return false;
  appendEvent(scope, node.id, "attach", artifact, file, now, session);

  return true;
}

function emptyNode(
  id: string,
  title: string,
  parent: string | null,
  ts: string
): WorkNode {
  return {
    id,
    title,
    parent,
    status: "active",
    stoppedAt: null,
    waitingOn: null,
    summary: null,
    decisions: [],
    artifacts: [],
    followUps: [],
    settledPrs: [],
    links: {},
    opened: ts,
    updated: ts,
    closedAsStale: null,
    keptOpen: false,
  };
}

function laneOf(event: WorkEvent): string {
  return event.session ?? "";
}

function parkLane(tree: ScopeTree, lane: string): void {
  const current = tree.nodes.get(tree.lanes.get(lane) ?? "");
  if (current?.status === "active") current.status = "parked";
  tree.lanes.delete(lane);
}

/** The lane that held the node, if one did. */
function release(tree: ScopeTree, node: WorkNode): string | undefined {
  const held = [...tree.lanes].find(([, id]) => id === node.id)?.[0];
  if (held !== undefined) tree.lanes.delete(held);

  return held;
}

/** A node is active in one session at a time, so entering it takes it over. */
function activate(tree: ScopeTree, node: WorkNode, lane: string): void {
  if (tree.lanes.get(lane) !== node.id) parkLane(tree, lane);
  release(tree, node);
  node.status = "active";
  node.waitingOn = null;
  tree.lanes.set(lane, node.id);
}

/** Finishing a detour hands the work back to the nearest unfinished ancestor no other session holds. */
function returnToParent(tree: ScopeTree, node: WorkNode, lane: string): void {
  let parent = node.parent ? tree.nodes.get(node.parent) : undefined;

  while (parent && parent.status === "done")
    parent = parent.parent ? tree.nodes.get(parent.parent) : undefined;

  if (parent && !isHeld(tree, parent)) activate(tree, parent, lane);
}

const RECORDS: readonly WorkEvent["type"][] = [
  "stopped",
  "decide",
  "attach",
  "follow-up",
];

function isFreeToPickUp(tree: ScopeTree, node: WorkNode): boolean {
  return node.status === "parked" && !isHeld(tree, node);
}

/**
 * Someone's work brings back an item closed as stale, and so does the note at a
 * resumed session's end. A session at its project root that records on it, or on
 * a parked node, has picked that work back up.
 */
function wake(tree: ScopeTree, node: WorkNode, event: WorkEvent): void {
  const wasStale = node.status === "stale";
  const lane = laneOf(event);

  if (isSomeonesWork(event)) touch(tree, node, event.ts);
  else if (wasStale) startLeftAlone(tree, node, event.ts);

  if (!RECORDS.includes(event.type) || tree.lanes.has(lane)) return;

  if (wasStale || isFreeToPickUp(tree, node)) activate(tree, node, lane);
}

function applyToNode(tree: ScopeTree, node: WorkNode, event: WorkEvent): void {
  wake(tree, node, event);

  switch (event.type) {
    case "enter":
      activate(tree, node, laneOf(event));
      break;
    case "park":
      if (event.stoppedAt) node.stoppedAt = event.stoppedAt;
      node.status = "parked";
      release(tree, node);
      break;
    case "wait":
      node.status = "waiting";
      node.waitingOn = event.on;
      release(tree, node);
      break;
    case "done": {
      node.status = "done";
      node.summary = event.summary ?? node.summary;
      const lane = release(tree, node);
      if (lane !== undefined) returnToParent(tree, node, lane);
      break;
    }
    case "stopped":
      node.stoppedAt = event.text;
      break;
    case "decide":
      node.decisions.push({ ts: event.ts, text: event.text, why: event.why });
      break;
    case "attach":
      addArtifact(node, {
        ts: event.ts,
        kind: event.kind,
        ref: event.ref,
        label: event.label,
      });
      break;
    case "follow-up":
      node.followUps.push({ ts: event.ts, text: event.text, due: event.due });
      break;
  }

  node.updated = event.ts;
}

function settlePr(
  tree: ScopeTree,
  event: Extract<WorkEvent, { type: "pr-settled" }>
): void {
  const node = tree.nodes.get(event.node);
  if (!node) return;
  const { ref, state, at } = event;
  node.settledPrs.push({ ref, state, at, closes: event.closes ?? [] });

  if (event.stoppedAt) node.stoppedAt = event.stoppedAt;
}

function apply(tree: ScopeTree, event: WorkEvent, takenBack: Set<string>): void {
  tree.laneSeen.set(laneOf(event), event.ts);

  if (event.type === "git-cursor") {
    tree.gitCursor = {
      branch: event.branch,
      head: event.head,
      ...(event.worktrees && { worktrees: event.worktrees }),
    };

    return;
  }

  if (event.type === "pr-settled") {
    settlePr(tree, event);

    return;
  }

  if (event.type === "stale") {
    closeAsStale(tree, event, takenBack);

    return;
  }

  if (event.type === "stale-undone") {
    takeBackStale(tree, event);

    return;
  }

  if (event.type === "open") {
    const parent = event.parent ?? PROJECT_ROOT;
    const node = emptyNode(event.node, event.title, parent, event.ts);
    node.links = event.links ?? {};
    tree.nodes.set(node.id, node);
    touch(tree, node, event.ts);
    activate(tree, node, laneOf(event));

    return;
  }

  const node = tree.nodes.get(event.node);
  if (node) applyToNode(tree, node, event);
}

export function buildTree(
  scope: string,
  events: WorkEvent[],
  session?: string
): ScopeTree {
  const tree: ScopeTree = {
    scope,
    root: emptyNode(PROJECT_ROOT, scope, null, ""),
    active: null,
    lanes: new Map(),
    laneSeen: new Map(),
    touched: new Map(),
    nodes: new Map(),
    gitCursor: null,
  };

  const own = events.filter((event) => event.scope === scope);
  const takenBack = closingsTakenBack(own);

  for (const event of own) apply(tree, event, takenBack);
  tree.active = tree.lanes.get(session ?? "") ?? null;

  return tree;
}

export function readTree(
  scope: string,
  file: string = progressTreeFile(),
  session: string | undefined = progressSession()
): ScopeTree {
  return buildTree(scope, readEvents(file), session);
}

export interface IdleNode {
  node: WorkNode;
  since: string;
}

/** Nodes another session holds: those it wrote to lately, and those it left idle. */
function heldByOthers(
  tree: ScopeTree,
  now: Date
): { busy: WorkNode[]; idle: IdleNode[] } {
  const busy: WorkNode[] = [];
  const idle: IdleNode[] = [];

  for (const [lane, id] of tree.lanes) {
    const node = tree.nodes.get(id);
    if (!node || node.status === "stale" || id === tree.active) continue;
    const since = tree.laneSeen.get(lane) ?? node.updated;
    if (now.getTime() - Date.parse(since) < IDLE_AFTER_MS) busy.push(node);
    else idle.push({ node, since });
  }

  return { busy: busy.sort(byRecent), idle };
}

/** Nodes another session is working on right now. */
export function activeElsewhere(tree: ScopeTree, now: Date = new Date()): WorkNode[] {
  return heldByOthers(tree, now).busy;
}

/** Nodes held by a session that has written nothing for a while: parked in all but name. */
export function idleElsewhere(tree: ScopeTree, now: Date = new Date()): IdleNode[] {
  return heldByOthers(tree, now).idle;
}

/** From the root down to the active node: the detours the user is inside of. */
export function activePath(tree: ScopeTree): WorkNode[] {
  const path: WorkNode[] = [];
  let node = tree.active ? tree.nodes.get(tree.active) : undefined;

  while (node) {
    path.unshift(node);
    node = node.parent ? tree.nodes.get(node.parent) : undefined;
  }

  return path;
}

function byRecent(a: WorkNode, b: WorkNode): number {
  return b.updated.localeCompare(a.updated);
}

export function nodesWithStatus(tree: ScopeTree, status: NodeStatus): WorkNode[] {
  return [...tree.nodes.values()].filter((n) => n.status === status).sort(byRecent);
}

/** An id, or any unambiguous prefix of one. */
export function findNode(tree: ScopeTree, idOrPrefix: string): WorkNode | null {
  const exact = tree.nodes.get(idOrPrefix);
  if (exact) return exact;
  const matches = [...tree.nodes.values()].filter((n) => n.id.startsWith(idOrPrefix));

  return matches.length === 1 ? matches[0] : null;
}
