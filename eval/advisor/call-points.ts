/**
 * Where Claude Code's own advisor was called in a transcript, and the session
 * as the advisor saw it then: every entry before the call, none after.
 */

import type { AdvisorEntry } from "../../src/advisor/history";
import { transcriptLines } from "../../src/bronze/transcript-lines";
import {
  CallNumbers,
  claudeLineEntries,
} from "../../src/targets/claude/session-transcript";

interface RawBlock {
  type?: string;
  name?: string;
  id?: string;
}

interface RawLine {
  isSidechain?: boolean;
  message?: { content?: unknown };
}

export interface CallPoint {
  callId: string;
  before: AdvisorEntry[];
  after: AdvisorEntry[];
}

const isAdvisorCall = (block: RawBlock) =>
  block?.type === "server_tool_use" && block.name === "advisor" && !!block.id;

function parsed(raw: string): RawLine | null {
  try {
    return JSON.parse(raw) as RawLine;
  } catch {
    return null;
  }
}

function blocks(line: RawLine | null): RawBlock[] {
  const content = line?.message?.content;

  return Array.isArray(content) ? content : [];
}

/** The ids of the advisor calls a main-session line makes. */
export function advisorCallIds(raw: string): string[] {
  const line = parsed(raw);
  if (!line || line.isSidechain) return [];

  return blocks(line)
    .filter(isAdvisorCall)
    .map((block) => block.id as string);
}

/** The line with its content cut just before the call's own block. */
function lineBeforeCall(raw: string, callId: string): string {
  const line = parsed(raw);
  const content = blocks(line);
  const at = content.findIndex((block) => block.id === callId);
  const kept = at < 0 ? content : content.slice(0, at);

  return JSON.stringify({ ...line, message: { ...line?.message, content: kept } });
}

interface PendingPoint {
  callId: string;
  at: number;
  head: AdvisorEntry[];
}

/** Every advisor call in one transcript, with the entries before and after it. */
export async function callPoints(path: string): Promise<CallPoint[]> {
  const entries: AdvisorEntry[] = [];
  const pending: PendingPoint[] = [];
  const seen = new Set<string>();
  const calls = new CallNumbers();

  for await (const { text } of transcriptLines(path)) {
    for (const callId of advisorCallIds(text).filter((id) => !seen.has(id))) {
      seen.add(callId);
      const head = claudeLineEntries(lineBeforeCall(text, callId), calls);
      pending.push({ callId, at: entries.length, head });
    }
    entries.push(...claudeLineEntries(text, calls));
  }

  return pending.map(({ callId, at, head }) => ({
    callId,
    before: [...entries.slice(0, at), ...head],
    after: entries.slice(at + head.length),
  }));
}
