/**
 * The line PAL copied at a session's end becomes the stopped-at of the session's
 * node, unless the session left a note by hand or finished what it worked on.
 */

import {
  appendEvent,
  buildTree,
  readEvents,
  scopeOf,
  type WorkEvent,
} from "./progress-tree";
import { openSessionNode } from "./progress-tree-session-node";
import { isSomeonesWork } from "./progress-tree-touch";

function isNoteByHand(event: WorkEvent): boolean {
  return (
    (event.type === "stopped" && !event.auto) ||
    (event.type === "park" && event.stoppedAt !== undefined)
  );
}

function leftItsOwn(events: WorkEvent[], node: string | null): boolean {
  return node
    ? events.some((event) => event.node === node && isNoteByHand(event))
    : events.some(isSomeonesWork);
}

function lastCopied(events: WorkEvent[], node: string | null): string | undefined {
  const copied = events.findLast(
    (event) => event.type === "stopped" && event.auto && event.node === node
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
  const events = readEvents(file);
  const { active } = buildTree(scope, events, session);
  const own = events.filter(
    (event) => event.scope === scope && event.session === session
  );
  if (leftItsOwn(own, active) || lastCopied(own, active) === text) return;
  const node = active ?? openSessionNode(scope, session, file, now);
  appendEvent(scope, node, "stopped", { text, auto: true }, file, now, session);
}
