/**
 * The line PAL copied at a session's end becomes the stopped-at of the item the
 * session worked on, unless a note by hand stands there or it is finished.
 */

import {
  appendEvent,
  buildTree,
  readEvents,
  type ScopeTree,
  scopeOf,
  type WorkEvent,
} from "./progress-tree";
import { openSessionNode } from "./progress-tree-session-node";
import { isSomeonesWork } from "./progress-tree-touch";

const LETS_GO: ReadonlySet<WorkEvent["type"]> = new Set(["park", "wait", "done"]);

function isNoteByHand(event: WorkEvent): boolean {
  return (
    (event.type === "stopped" && !event.auto) ||
    (event.type === "park" && event.stoppedAt !== undefined)
  );
}

const isRecordedWork = (event: WorkEvent) =>
  isSomeonesWork(event) && event.type !== "enter";

/** The item the session worked on last and did not let go of, also once another session entered it. */
function itemWorkedOn(tree: ScopeTree, work: WorkEvent[]): string | null {
  const { active } = tree;
  if (active) return work.some((event) => event.node === active) ? active : null;
  const last = work.at(-1);
  if (!last || LETS_GO.has(last.type)) return null;

  return tree.nodes.get(last.node)?.status === "done" ? null : last.node;
}

/** Another session's note gives way only to work this one recorded on the item after it. */
function noteByHandStands(onItem: WorkEvent[], session: string | undefined): boolean {
  const own = (event: WorkEvent) => event.session === session;
  const at = onItem.findLastIndex(isNoteByHand);
  if (at === -1) return false;

  return (
    onItem.some((event) => own(event) && isNoteByHand(event)) ||
    !onItem.slice(at).some((event) => own(event) && isRecordedWork(event))
  );
}

function lastCopied(onItem: WorkEvent[], session: string | undefined) {
  const copied = onItem.findLast(
    (event) => event.type === "stopped" && event.auto && event.session === session
  );

  return copied?.type === "stopped" ? copied.text : undefined;
}

export function recordWhereSessionStopped(
  cwd: string,
  session: string | undefined,
  text: string,
  file?: string,
  now: Date = new Date()
): void {
  if (!text) return;
  const scope = scopeOf(cwd);
  const events = readEvents(file).filter((event) => event.scope === scope);
  const work = events.filter(
    (event) => event.session === session && isSomeonesWork(event)
  );
  const node = work.length
    ? itemWorkedOn(buildTree(scope, events, session), work)
    : openSessionNode(scope, session, file, now);
  if (!node) return;
  const onItem = events.filter((event) => event.node === node);
  if (noteByHandStands(onItem, session) || lastCopied(onItem, session) === text) return;
  appendEvent(scope, node, "stopped", { text, auto: true }, file, now, session);
}
