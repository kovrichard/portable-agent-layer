/**
 * Where the progress tree enters an agent's context: the block every new or
 * compacted session starts with, and the line every prompt carries.
 */

import { sessionDir } from "../core/session-dir";
import { reactionTo } from "../opinions/interaction-reaction";
import { progressSession } from "./progress-session";
import { readTree, scopeOf } from "./progress-tree";
import { type GhRunner, ghPrView, settleAttachedPrs } from "./progress-tree-prs";
import {
  renderCompactedContext,
  renderPromptLine,
  renderSessionContext,
} from "./progress-tree-render";
import { closeStaleItemsOncePerDay } from "./stale-daily";
import { renderAnnouncement } from "./stale-render";
import { tellClosedAsStale } from "./stale-told";
import { ticketsThatLookDone } from "./ticket-close-proposals";

function sessionTree(cwd: string, hookSession: string | undefined) {
  return readTree(scopeOf(cwd), undefined, progressSession(hookSession));
}

/** Where the work stands, for a session the agent just compacted: no lists to pick other work from. */
export function loadCompactedProgressContext(
  cwd: string = sessionDir(),
  hookSession?: string
): string {
  return renderCompactedContext(sessionTree(cwd, hookSession));
}

export function loadProgressTreeContext(
  cwd: string = sessionDir(),
  hookSession?: string,
  gh: GhRunner = ghPrView
): string {
  const announced = closeStaleItemsOncePerDay({ session: progressSession(hookSession) });
  settleAttachedPrs(scopeOf(cwd), cwd, { gh });

  const tree = sessionTree(cwd, hookSession);
  const context = renderSessionContext(
    tree,
    new Date(),
    ticketsThatLookDone(tree),
    tellClosedAsStale(tree)
  );

  return [announced ? renderAnnouncement(announced) : "", context]
    .filter(Boolean)
    .join("\n");
}

export function progressTreePromptLine(
  userText: string,
  cwd: string = sessionDir(),
  hookSession?: string
): string | null {
  const newTopic = userText !== "" && reactionTo(userText, undefined) === "new-topic";
  const line = renderPromptLine(sessionTree(cwd, hookSession), newTopic);

  return line ? `<system-reminder>${line}</system-reminder>` : null;
}
