/**
 * Session boundaries as events: when a session opened and why, when and why it
 * closed, and when its context was compacted.
 */

import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { appendEvent, type LoggedEvent, logQuietly } from "../bronze/events";
import {
  type HookTurnPayload,
  hookSessionId,
  isSubagentPayload,
  subagentIdOf,
} from "../core/hook-payload";
import { palPkg } from "../core/paths";
import { compactionsSince } from "../silver/compactions";
import { eventsFrom } from "../silver/events-of-type";
import { sessionStartsSince } from "../silver/session-starts";
import { turnsTable } from "../silver/turns";

const SESSION_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const TRANSCRIPT_TAIL_BYTES = 256 * 1024;
const MAX_FIELD = 64;

export interface SessionStartPayload extends HookTurnPayload {
  source?: string;
  model?: unknown;
}

interface SessionEndPayload extends HookTurnPayload {
  reason?: string;
}

interface CompactionPayload extends HookTurnPayload {
  trigger?: string;
  custom_instructions?: string;
  customInstructions?: string;
  transcript_path?: string;
  transcriptPath?: string;
  context_tokens?: number;
  agent_id?: string;
}

function palVersion(): string | null {
  try {
    return JSON.parse(readFileSync(resolve(palPkg(), "package.json"), "utf-8")).version;
  } catch {
    return null;
  }
}

function timezone(now: Date) {
  return {
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    utcOffsetMin: 0 - now.getTimezoneOffset(),
  };
}

function modelOf(model: unknown): string | null {
  if (typeof model === "string") return model;
  const id = (model as { id?: unknown } | null)?.id;

  return typeof id === "string" ? id : null;
}

function nearestDotGitDir(start: string): string | null {
  let dir = resolve(start);

  while (true) {
    if (existsSync(resolve(dir, ".git"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function gitDirOf(start: string): string | null {
  const dir = nearestDotGitDir(start);
  if (dir === null) return null;
  const dotGit = resolve(dir, ".git");
  if (statSync(dotGit).isDirectory()) return dotGit;
  const pointer = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf-8"))?.[1];

  return pointer ? resolve(dir, pointer.trim()) : null;
}

/**
 * The repo a folder belongs to: the main checkout for a linked worktree, otherwise
 * the folder that holds `.git`. Reads files only; it never starts git.
 */
export function repoRootOf(cwd: string): string | null {
  const dir = nearestDotGitDir(cwd);
  if (dir === null) return null;

  try {
    const gitDir = gitDirOf(dir);
    const linked = gitDir
      ? /^(.*)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.exec(gitDir)
      : null;

    return linked ? linked[1] : dir;
  } catch {
    return dir;
  }
}

export function isInGitRepo(cwd: string): boolean {
  return gitDirOf(cwd) !== null;
}

export function gitBranchOf(cwd: string): string | null {
  try {
    const gitDir = gitDirOf(cwd);
    if (!gitDir) return null;
    const head = readFileSync(resolve(gitDir, "HEAD"), "utf-8").trim();
    const branch = /^ref: refs\/heads\/(.+)$/.exec(head)?.[1] ?? "detached";

    return branch.slice(0, MAX_FIELD);
  } catch {
    return null;
  }
}

function runtimeSettings() {
  return {
    effort: process.env.CLAUDE_EFFORT || null,
    entrypoint: process.env.CLAUDE_CODE_ENTRYPOINT || null,
  };
}

export function logSessionStart(
  payload: SessionStartPayload | null,
  now: Date = new Date()
): void {
  logQuietly("session_start", () =>
    appendEvent(
      "session_start",
      {
        source: payload?.source ?? null,
        model: modelOf(payload?.model),
        ...runtimeSettings(),
        branch: gitBranchOf(process.cwd()),
        palVersion: palVersion(),
        ...timezone(now),
      },
      { ts: now.toISOString(), session: hookSessionId(payload) ?? null }
    )
  );
}

function sessionEvents(session: string, now: Date) {
  const since = new Date(now.getTime() - SESSION_LOOKBACK_MS);
  const ofSession = (e: LoggedEvent) => e.session === session;

  return {
    start: sessionStartsSince(since).find(ofSession),
    turns: eventsFrom(turnsTable, since).filter(ofSession).length,
  };
}

function sessionSummary(session: string | null, now: Date) {
  if (!session) return { durationSec: null, turns: null };
  const { start, turns } = sessionEvents(session, now);
  const durationSec = start
    ? Math.round((now.getTime() - Date.parse(start.ts)) / 1000)
    : null;

  return { durationSec, turns };
}

export function logSessionEnd(
  payload: SessionEndPayload | null,
  now: Date = new Date()
): void {
  const session = hookSessionId(payload) ?? null;
  logQuietly("session_end", () =>
    appendEvent(
      "session_end",
      { reason: payload?.reason ?? null, ...sessionSummary(session, now) },
      { ts: now.toISOString(), session }
    )
  );
}

function transcriptTail(path: string): string {
  const size = statSync(path).size;
  const length = Math.min(size, TRANSCRIPT_TAIL_BYTES);
  const buffer = Buffer.alloc(length);
  const fd = openSync(path, "r");

  try {
    readSync(fd, buffer, 0, length, size - length);
  } finally {
    closeSync(fd);
  }

  return buffer.toString("utf-8");
}

interface ContextUsage {
  input_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

interface UsageLine {
  usage: ContextUsage;
  timestamp?: string;
}

function usageLineOf(line: string): UsageLine | null {
  try {
    const entry = JSON.parse(line);
    const usage = entry?.message?.usage;

    return usage ? { usage, timestamp: entry.timestamp } : null;
  } catch {
    return null;
  }
}

function isCompactBoundary(line: string): boolean {
  return line.includes('"compact_boundary"');
}

function predatesCompaction(entry: UsageLine, compactedAt: string | null): boolean {
  return Boolean(compactedAt && entry.timestamp && entry.timestamp < compactedAt);
}

function usageSinceLastCompaction(
  lines: string[],
  compactedAt: string | null
): ContextUsage | null {
  for (const line of lines.toReversed()) {
    if (isCompactBoundary(line)) return null;
    const entry = usageLineOf(line);
    if (entry) return predatesCompaction(entry, compactedAt) ? null : entry.usage;
  }

  return null;
}

export function lastCompactionAt(
  session: string | null,
  now: Date = new Date()
): string | null {
  if (!session) return null;
  const since = new Date(now.getTime() - SESSION_LOOKBACK_MS);
  const sinceTs = since.toISOString();
  const times = compactionsSince(since)
    .filter((e) => e.session === session && e.ts >= sinceTs)
    .map((e) => e.ts);

  return times.length > 0 ? (times.toSorted().at(-1) ?? null) : null;
}

export function contextTokensOf(
  transcriptPath: string | undefined,
  compactedAt: string | null = null
): number | null {
  if (!transcriptPath || !existsSync(transcriptPath)) return null;
  const lines = transcriptTail(transcriptPath).split("\n");
  const usage = usageSinceLastCompaction(lines, compactedAt);
  if (!usage) return null;

  return (
    (usage.input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0)
  );
}

function usageMessageOf(line: string): { model?: unknown } | null {
  try {
    const message = JSON.parse(line)?.message;

    return message?.usage ? message : null;
  } catch {
    return null;
  }
}

export function contextModelOf(transcriptPath: string | undefined): string | null {
  if (!transcriptPath || !existsSync(transcriptPath)) return null;
  const lines = transcriptTail(transcriptPath).split("\n").reverse();
  const model = lines.map(usageMessageOf).find((m) => m !== null)?.model;

  return typeof model === "string" ? model : null;
}

function instructionsOf(payload: CompactionPayload | null): string | undefined {
  return payload?.custom_instructions ?? payload?.customInstructions;
}

function compactedTokensOf(payload: CompactionPayload | null): number | null {
  if (typeof payload?.context_tokens === "number") return payload.context_tokens;

  if (isSubagentPayload(payload)) return null;

  return contextTokensOf(payload?.transcript_path ?? payload?.transcriptPath);
}

export function logCompaction(
  payload: CompactionPayload | null,
  now: Date = new Date()
): void {
  logQuietly("compaction", () =>
    appendEvent(
      "compaction",
      {
        trigger: payload?.trigger ?? null,
        withInstructions: Boolean(instructionsOf(payload)?.trim()),
        contextTokens: compactedTokensOf(payload),
        agentId: subagentIdOf(payload),
      },
      { ts: now.toISOString(), session: hookSessionId(payload) ?? null }
    )
  );
}
