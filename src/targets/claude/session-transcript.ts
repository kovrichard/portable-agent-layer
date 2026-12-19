/**
 * Claude Code's side of the advisor: which transcript belongs to the session
 * that ran `pal cli advise`, and that transcript read as advisor entries.
 */

import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { AdvisorEntry } from "../../advisor/history";
import { shorten } from "../../advisor/history";
import { transcriptLines } from "../../bronze/transcript-lines";
import { platform } from "../../core/paths";

/** Bounds memory on a gigabyte transcript; history.ts cuts further. */
const READ_CAP = 40_000;
const ADVISE_COMMAND = /\bpal cli advise\b/;
const NATIVE_ADVICE_HIDDEN =
  "[Claude Code stores this advice encrypted; it cannot be read]";

export function claudeSessionId(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.CLAUDE_CODE_SESSION_ID?.trim() || null;
}

export function claudeTranscriptPath(sessionId: string): string | null {
  const projects = resolve(platform.claudeDir(), "projects");
  if (!existsSync(projects)) return null;

  for (const folder of readdirSync(projects)) {
    const candidate = resolve(projects, folder, `${sessionId}.jsonl`);
    if (existsSync(candidate)) return candidate;
  }

  return null;
}

interface Block {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  input?: { command?: unknown };
  content?: unknown;
  tool_use_id?: string;
  is_error?: boolean;
}

interface Line {
  type?: string;
  isSidechain?: boolean;
  isCompactSummary?: boolean;
  message?: { content?: unknown };
  attachment?: { type?: string; content?: unknown; hookName?: string };
}

/**
 * Numbers each tool call so a result printed after parallel calls says which
 * call it answers, and remembers which calls asked the advisor.
 */
export class CallNumbers {
  private readonly numbers = new Map<string, number>();
  private readonly adviceCalls = new Set<string>();

  number(id = ""): number {
    const known = this.numbers.get(id);
    if (known) return known;
    const next = this.numbers.size + 1;
    this.numbers.set(id, next);

    return next;
  }

  markAdvice(id = ""): void {
    this.adviceCalls.add(id);
  }

  isAdvice(id = ""): boolean {
    return this.adviceCalls.has(id);
  }
}

const entry = (kind: AdvisorEntry["kind"], text: string): AdvisorEntry => ({
  kind,
  text: shorten(text, READ_CAP),
});

function partText(part: unknown): string {
  if (typeof part === "string") return part;
  const block = part as Block;

  return block?.type === "text" ? (block.text ?? "") : `[${block?.type ?? "unknown"}]`;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;

  return Array.isArray(content) ? content.map(partText).join("\n") : "";
}

const asksAdvisor = (block: Block) =>
  block.name === "advisor" ||
  (block.name === "Bash" && ADVISE_COMMAND.test(String(block.input?.command ?? "")));

function callEntry(block: Block, calls: CallNumbers): AdvisorEntry {
  if (asksAdvisor(block)) calls.markAdvice(block.id);

  return entry(
    "tool_call",
    `#${calls.number(block.id)} ${block.name} ${JSON.stringify(block.input ?? {})}`
  );
}

function resultEntry(block: Block, calls: CallNumbers): AdvisorEntry {
  const failed = block.is_error ? " [error]" : "";
  const head = `of #${calls.number(block.tool_use_id)}${failed}`;
  const body =
    block.type === "advisor_tool_result" ? NATIVE_ADVICE_HIDDEN : textOf(block.content);
  const kind = calls.isAdvice(block.tool_use_id) ? "advice" : "tool_result";

  return entry(kind, `${head}\n${body}`);
}

function blockEntry(block: Block, calls: CallNumbers): AdvisorEntry | null {
  if (block.type === "text" && block.text?.trim()) return entry("assistant", block.text);

  if (block.type === "tool_use" || block.type === "server_tool_use")
    return callEntry(block, calls);

  if (block.type === "tool_result" || block.type === "advisor_tool_result")
    return resultEntry(block, calls);

  return null;
}

function blocksOf(line: Line): Block[] {
  const content = line.message?.content;
  if (typeof content === "string") return [{ type: "user-text", text: content }];

  return Array.isArray(content) ? content : [];
}

function userEntry(line: Line, text: string): AdvisorEntry {
  return entry("user", line.isCompactSummary ? `[compaction summary]\n${text}` : text);
}

function messageEntries(line: Line, calls: CallNumbers): AdvisorEntry[] {
  return blocksOf(line).flatMap((block) => {
    if (block.type === "user-text" || (line.type === "user" && block.type === "text"))
      return block.text?.trim() ? [userEntry(line, block.text)] : [];

    return [blockEntry(block, calls)].filter((found) => found !== null);
  });
}

function attachmentEntries(line: Line): AdvisorEntry[] {
  const attached = line.attachment;
  if (attached?.type !== "hook_additional_context") return [];
  const text = textOf(attached.content);

  return text.trim() ? [entry("context", `${attached.hookName ?? "hook"}: ${text}`)] : [];
}

export function claudeLineEntries(
  raw: string,
  calls = new CallNumbers()
): AdvisorEntry[] {
  let line: Line;

  try {
    line = JSON.parse(raw);
  } catch {
    return [];
  }

  if (line.isSidechain) return [];

  if (line.type === "user" || line.type === "assistant")
    return messageEntries(line, calls);

  return line.type === "attachment" ? attachmentEntries(line) : [];
}

export async function claudeEntries(path: string): Promise<AdvisorEntry[]> {
  const entries: AdvisorEntry[] = [];
  const calls = new CallNumbers();

  for await (const line of transcriptLines(path))
    entries.push(...claudeLineEntries(line.text, calls));

  return entries;
}
