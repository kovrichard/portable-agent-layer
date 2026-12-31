/**
 * The last exchange before a compaction.
 *
 * A summary can collapse the turn that was in flight when the window filled, so
 * the originals are re-injected verbatim on the next session. Everything here
 * used to sit inside the spawned hook: the budget split and which file is read.
 */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { paths } from "../core/paths";

/** Hook output is capped at 10,000 chars; the rest is headroom for the framing. */
const MAX_OUTPUT = 9_000;

/** The user's half. The assistant's reply is the longer of the two in most turns. */
const USER_SHARE = 0.4;

/** Held back for the reminder's headings and framing text. */
const FRAMING_RESERVE = 300;

export interface SavedExchange {
  sessionId: string;
  timestamp: string;
  trigger: string | null;
  customInstructions: string | null;
  userMessage: string;
  assistantMessage: string;
}

export interface RecallBudget {
  user: number;
  assistant: number;
}

export function recallBudget(max: number = MAX_OUTPUT): RecallBudget {
  const user = Math.floor(max * USER_SHARE);

  return { user, assistant: max - user - FRAMING_RESERVE };
}

/** Says how much was dropped, so a truncated message cannot read as a complete one. */
export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;

  return `${s.slice(0, max)}\n[... truncated ${s.length - max} chars]`;
}

function exchangeDir(): string {
  return resolve(paths.state(), "last-exchange");
}

/** The session's own file or nothing: any other file is another session's conversation. */
export function findSavedExchange(sessionId?: string): string | null {
  if (!sessionId) return null;
  const file = resolve(exchangeDir(), `${sessionId}.json`);

  return existsSync(file) ? file : null;
}

export function buildRecall(saved: SavedExchange, budget = recallBudget()): string {
  return [
    "<system-reminder>",
    "## Last exchange before compaction",
    "_Restored verbatim from PAL state. The compaction summary may have collapsed this; the originals are below._",
    "",
    "**User:**",
    truncate(saved.userMessage || "(no user message captured)", budget.user),
    "",
    "**Assistant:**",
    truncate(
      saved.assistantMessage || "(no assistant message captured)",
      budget.assistant
    ),
    "</system-reminder>",
  ].join("\n");
}
