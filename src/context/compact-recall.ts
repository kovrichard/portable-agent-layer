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

/** Nothing is shortened below this: an exchange would then be more frame than text. */
const SMALLEST_PIECE = 2 * FRAMING_RESERVE;

/** What the newest log entry keeps beside an exchange that needs all the room. */
const NEWEST_ENTRY = 1_000;

/** How much shorter each next try is. */
const NEXT_TRY = 0.9;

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

/**
 * Claude Code hands the model our reminder tags escaped, and does not say whether
 * it measures before or after: https://code.claude.com/docs/en/hooks#add-context-for-claude
 */
const lengthOnceEscaped = (text: string) =>
  text.replaceAll(/<(?=\/?system-reminder>)/g, "&lt;").length;

const lengthOf = (recall: Recall) => lengthOnceEscaped(assemble(recall));

type KeptExchange = Pick<Recall, "exchange" | "leftOut">;

function keptExchange(saved: SavedExchange | null, max: number): KeptExchange {
  if (!saved) return { exchange: "", leftOut: [] };
  const file = exchangeFile(saved.sessionId);

  if (max < SMALLEST_PIECE)
    return { exchange: "", leftOut: [`the last exchange (${file})`] };
  const whole = { user: Number.POSITIVE_INFINITY, assistant: Number.POSITIVE_INFINITY };
  const exchange = buildRecall(saved, recallBudget(max));
  const isCut = exchange !== buildRecall(saved, whole);

  return {
    exchange,
    leftOut: isCut ? [`the rest of the last exchange (${file})`] : [],
  };
}

function missingEntries(run: RunRecall, shown: string[]): string[] {
  const all = run.history.length;
  const dropped = all - shown.length;
  const cut = shown.filter((entry, i) => entry !== run.history[dropped + i]).length;
  const missing = [
    dropped > 0 ? `the oldest ${dropped} of the run's ${all} log entries` : "",
    cut > 0 ? `part of ${cut} long log ${cut === 1 ? "entry" : "entries"}` : "",
  ];

  return missing.filter(Boolean).map((what) => `${what} (\`${run.command}\`)`);
}

function recallOf(run: RunRecall | null, shown: string[], kept: KeptExchange): Recall {
  return {
    orders: run?.orders ?? "",
    exchange: kept.exchange,
    history: shown,
    leftOut: [...(run ? missingEntries(run, shown) : []), ...kept.leftOut],
  };
}

/** An entry that fills the space on its own gets half of it, so that it pushes out no other. */
function withoutGiants(history: string[], space: number): string[] {
  if (space < SMALLEST_PIECE) return history;

  return history.map((entry) =>
    entry.length > space ? truncate(entry, Math.floor(space / 2)) : entry
  );
}

function* withShorterOrders(recall: Recall, command: string): Generator<Recall> {
  const whole = recall.orders.split("\n");
  const shorter = (orders: string[], what: string) => ({
    ...recall,
    orders: orders.join("\n"),
    leftOut: [...recall.leftOut, `${what} of the run's rules and tasks (\`${command}\`)`],
  });
  const cutTo = (max: number) => whole.map((line) => truncate(line, max));
  const longest = Math.max(...whole.map((line) => line.length));

  for (let max = longest * NEXT_TRY; max >= SMALLEST_PIECE; max *= NEXT_TRY)
    yield shorter(cutTo(Math.floor(max)), "part");

  const lines = cutTo(SMALLEST_PIECE);

  for (let count = lines.length - 1; count > 0; count--)
    yield shorter(lines.slice(0, count), `the last ${lines.length - count} lines`);
}

/** The recall in ever shorter forms: the log goes first but for its newest entry, then the exchange, the run's orders last. */
function* everShorter(
  run: RunRecall | null,
  saved: SavedExchange | null,
  limit: number
): Generator<Recall> {
  const exchange = keptExchange(saved, MAX_OUTPUT);
  const entries = run?.history ?? [];
  yield recallOf(run, entries, exchange);

  const shown = withoutGiants(entries, limit - lengthOf(recallOf(run, [], exchange)));

  for (let dropped = 0; dropped < shown.length; dropped++)
    yield recallOf(run, shown.slice(dropped), exchange);

  const newest = entries.slice(-1).map((entry) => truncate(entry, NEWEST_ENTRY));
  const frame = recallOf(run, newest, keptExchange(saved, 0));
  const free = Math.min(MAX_OUTPUT, limit - lengthOf(frame));

  for (let max = free; max >= SMALLEST_PIECE; max = Math.floor(max * NEXT_TRY))
    yield recallOf(run, newest, keptExchange(saved, max));

  yield frame;
  const shortest = recallOf(run, [], keptExchange(saved, 0));
  yield shortest;

  if (run) yield* withShorterOrders(shortest, run.command);
}

/** Everything a compacted session gets back, in the longest form its agent shows whole. */
export function compactRecall(
  run: RunRecall | null,
  saved: SavedExchange | null,
  limit: number | null = hookTextLimit()
): string {
  const room = limit ?? Number.POSITIVE_INFINITY;
  let text = "";

  for (const recall of everShorter(run, saved, room)) {
    text = assemble(recall);
    if (lengthOnceEscaped(text) <= room) break;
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
