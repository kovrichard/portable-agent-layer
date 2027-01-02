/** What the progress tree's log holds, and the tree it replays to. */

/** `stale` is closed by PAL because nobody returned to it, which is not finished. */
export type NodeStatus = "active" | "parked" | "waiting" | "done" | "stale";

export type ArtifactKind =
  "commit" | "branch" | "pr" | "artifact" | "file" | "run" | "link" | "worktree" | "isc";

export const ARTIFACT_KINDS: readonly ArtifactKind[] = [
  "commit",
  "branch",
  "pr",
  "artifact",
  "file",
  "run",
  "link",
  "worktree",
  "isc",
];

interface NodeLinks {
  /** An ISC id; nodes linked before ids were strings hold the old number. */
  isc?: string | number;
  commitment?: string;
}

interface EventBase {
  id: string;
  ts: string;
  scope: string;
  node: string;
  session?: string;
}

export type WorkEvent = EventBase &
  (
    | { type: "open"; title: string; parent: string | null; links?: NodeLinks }
    | { type: "enter" }
    | { type: "park"; stoppedAt?: string }
    | { type: "wait"; on: string }
    | { type: "done"; summary?: string }
    | { type: "stopped"; text: string; auto?: true }
    | { type: "decide"; text: string; why?: string }
    | { type: "attach"; kind: ArtifactKind; ref: string; label?: string }
    | { type: "follow-up"; text: string; due?: string }
    | { type: "git-cursor"; branch: string; head: string; worktrees?: string[] }
    | {
        type: "pr-settled";
        ref: string;
        state: "merged" | "closed";
        at: string;
        stoppedAt?: string;
        closes?: string[];
      }
    /** These two name no node of their own, so a PAL from before them reads past them. */
    | { type: "stale"; after: number; items: StaleItem[] }
    | { type: "stale-undone"; pass: string; items: string[] }
  );

/** A pass is named by the time its closings carry. `touched` is when the closing machine saw the last work on it; later work it had not seen yet keeps the item open. */
export interface StaleItem {
  node: string;
  touched: string;
}

export type EventPayload<T extends WorkEvent["type"]> = Omit<
  Extract<WorkEvent, { type: T }>,
  keyof EventBase | "type"
>;

interface Decision {
  ts: string;
  text: string;
  why?: string;
}

export interface NodeArtifact {
  ts: string;
  kind: ArtifactKind;
  ref: string;
  label?: string;
}

interface FollowUp {
  ts: string;
  text: string;
  due?: string;
}

export interface SettledPr {
  ref: string;
  state: "merged" | "closed";
  at: string;
  closes: string[];
}

export interface WorkNode {
  id: string;
  title: string;
  parent: string | null;
  status: NodeStatus;
  stoppedAt: string | null;
  waitingOn: string | null;
  summary: string | null;
  decisions: Decision[];
  artifacts: NodeArtifact[];
  followUps: FollowUp[];
  settledPrs: SettledPr[];
  links: NodeLinks;
  opened: string;
  updated: string;
  closedAsStale: string | null;
  /** The user took its closing back, so it stays open until someone works on it. */
  keptOpen: boolean;
}

interface GitCursor {
  branch: string;
  head: string;
  worktrees?: string[];
}

/**
 * One project's tree: `root` is the project itself, the parent of every
 * top-level node, shared by all sessions and never stored. `active` is the
 * viewing session's node (null while it sits at the root); `lanes` holds every
 * session's, keyed by session ("" for none), and `laneSeen` when each last wrote.
 * `touched` is when someone last worked on each node or on anything under it.
 */
export interface ScopeTree {
  scope: string;
  root: WorkNode;
  active: string | null;
  lanes: Map<string, string>;
  laneSeen: Map<string, string>;
  touched: Map<string, string>;
  nodes: Map<string, WorkNode>;
  gitCursor: GitCursor | null;
}
