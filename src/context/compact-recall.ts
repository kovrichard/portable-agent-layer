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
import { hookTextLimit } from "../core/agent";
import { paths } from "../core/paths";
import type { RunRecall } from "../safety/run-mode-gate";

/** The longest exchange or brief any agent gets back. */
const MAX_OUTPUT = 9_000;

/** The user's half. The assistant's reply is the longer of the two in most turns. */
const USER_SHARE = 0.4;

/** Held back for the reminder's headings and framing text. */
const FRAMING_RESERVE = 300;

/** Claude Code escapes our reminder tags, and its docs do not say which length it measures. */
const TAG_ESCAPING = 100;

/** Under this a shortened exchange would be more frame than text. */
const SMALLEST_EXCHANGE = 2 * FRAMING_RESERVE;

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

const exchangeFile = (sessionId: string) => resolve(exchangeDir(), `${sessionId}.json`);

/** The session's own file or nothing: any other file is another session's conversation. */
export function findSavedExchange(sessionId?: string): string | null {
  if (!sessionId) return null;
  const file = exchangeFile(sessionId);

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

interface Recall {
  orders: string;
  exchange: string;
  history: string[];
  leftOut: string[];
}

const reminder = (lines: string[]) =>
  ["<system-reminder>", ...lines, "</system-reminder>"].join("\n");

function assemble({ orders, exchange, history, leftOut }: Recall): string {
  const closing = [
    ...(history.length > 0 ? ["## What the active run has logged, newest last"] : []),
    ...(leftOut.length > 0
      ? [`_Left out to keep this text short enough to reach you: ${leftOut.join("; ")}._`]
      : []),
    ...history,
  ];
  const blocks = [
    orders
      ? reminder(["## Active run — re-read before doing anything else", orders])
      : "",
    exchange,
    closing.length > 0 ? reminder(closing) : "",
  ];

  return blocks.filter(Boolean).join("\n\n");
}

function withoutOldest(run: RunRecall | null, exchange: string, dropped: number): Recall {
  const history = run?.history ?? [];

  return {
    orders: run?.orders ?? "",
    exchange,
    history: history.slice(dropped),
    leftOut:
      run && dropped > 0
        ? [
            `the oldest ${dropped} of the run's ${history.length} log entries (\`${run.command}\`)`,
          ]
        : [],
  };
}

function missing(recall: Recall, what: string, where: string): Recall {
  return { ...recall, leftOut: [...recall.leftOut, `${what} (${where})`] };
}

function* withFewerOrders(recall: Recall, command: string, room: number) {
  const lines = recall.orders.split("\n");

  for (let count = lines.length - 1; count > 0; count--)
    yield missing(
      { ...recall, orders: lines.slice(0, count).join("\n") },
      `the last ${lines.length - count} lines of the run's rules and tasks`,
      `\`${command}\``
    );

  const rest = missing(recall, "most of the run's rules and tasks", `\`${command}\``);
  const free = room - assemble({ ...rest, orders: "" }).length - FRAMING_RESERVE;
  yield { ...rest, orders: truncate(recall.orders, free) };
}

/** The recall in ever shorter forms: the log goes first, then the exchange, the run's orders last. */
function* everShorter(
  run: RunRecall | null,
  saved: SavedExchange | null,
  room: number
): Generator<Recall> {
  const exchange = saved ? buildRecall(saved) : "";
  const entries = run?.history.length ?? 0;

  for (let dropped = 0; dropped <= entries; dropped++)
    yield withoutOldest(run, exchange, dropped);

  let orders = withoutOldest(run, "", entries);

  if (saved) {
    const file = exchangeFile(saved.sessionId);
    const shortened = missing(orders, "the rest of the last exchange", file);
    const free = room - assemble(shortened).length;
    if (free >= SMALLEST_EXCHANGE)
      yield { ...shortened, exchange: buildRecall(saved, recallBudget(free)) };
    orders = missing(orders, "the last exchange", file);
  }

  yield orders;

  if (run) yield* withFewerOrders(orders, run.command, room);
}

/** Everything a compacted session gets back, in the longest form its agent shows whole. */
export function compactRecall(
  run: RunRecall | null,
  saved: SavedExchange | null,
  limit: number | null = hookTextLimit()
): string {
  const room = (limit ?? Number.POSITIVE_INFINITY) - TAG_ESCAPING;
  let text = "";

  for (const recall of everShorter(run, saved, room)) {
    text = assemble(recall);
    if (text.length <= room) break;
  }

  return text;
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
