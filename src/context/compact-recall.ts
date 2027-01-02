/**
 * What a compacted context gets back: a session its last exchange, a subagent its brief.
 *
 * A summary can collapse the turn that was in flight when the window filled, so
 * the originals are re-injected verbatim on the next session. Everything here
 * used to sit inside the spawned hook: the budget split and which file is read.
 */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { openingUserText } from "../bronze/transcript";
import { paths } from "../core/paths";

/** 2027-01-01: past this many chars Claude Code shows only a preview, https://code.claude.com/docs/en/hooks. */
export const HOOK_OUTPUT_LIMIT = 10_000;

/** The rest is headroom for the framing. */
const MAX_OUTPUT = HOOK_OUTPUT_LIMIT - 1_000;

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

export interface SubagentPayload {
  agent_id?: string;
  transcript_path?: string;
}

/** Claude Code names only the main session's transcript; a subagent's is in the folder beside it. */
function subagentTranscript(payload: SubagentPayload | null): string | null {
  const { agent_id = "", transcript_path } = payload ?? {};
  if (!transcript_path || !/^[\w-]+$/.test(agent_id)) return null;
  const sessionDir = transcript_path.replace(/\.jsonl$/, "");

  return resolve(sessionDir, "subagents", `agent-${agent_id}.jsonl`);
}

export async function subagentBriefRecall(
  payload: SubagentPayload | null
): Promise<string> {
  const transcript = subagentTranscript(payload);
  const brief = transcript ? await openingUserText(transcript) : "";
  if (!brief) return "";

  return [
    "<system-reminder>",
    "## Your task, as it was given to you",
    "_Restored verbatim by PAL; the compaction summary may have reworded it. This is not a new request: continue from where the summary leaves off, and follow any later instruction over this one._",
    "",
    truncate(brief, MAX_OUTPUT - FRAMING_RESERVE),
    "</system-reminder>",
  ].join("\n");
}
