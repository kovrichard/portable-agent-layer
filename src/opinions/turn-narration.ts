/**
 * What an agent wrote while it worked on a turn: its text between tool calls and
 * its non-empty thinking summaries, read from the turn's own transcript lines.
 * The final reply is recorded on its own, so it is left out here.
 */

import { extractContent, type Message, messageOfLine } from "../bronze/transcript";
import { isPromptLine } from "./claim-check";

export interface TurnNarration {
  narration: string[];
  thinking: string[];
}

export const NO_NARRATION: TurnNarration = { narration: [], thinking: [] };

interface WorkingEntry {
  type?: string;
  isSidechain?: boolean;
  message?: { content?: unknown };
  payload?: { type?: string; summary?: { text?: unknown }[] };
}

function entryOf(line: string): WorkingEntry | null {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function claudeThinking(entry: WorkingEntry): string[] {
  const content = entry.message?.content;
  if (!Array.isArray(content)) return [];

  return content
    .filter((block) => block?.type === "thinking")
    .map((block) => String(block.thinking ?? ""));
}

function codexReasoning(entry: WorkingEntry): string[] {
  return (entry.payload?.summary ?? []).map((part) => String(part?.text ?? ""));
}

function thinkingOf(entry: WorkingEntry): string[] {
  if (entry.type === "assistant") return claudeThinking(entry);

  return entry.type === "response_item" && entry.payload?.type === "reasoning"
    ? codexReasoning(entry)
    : [];
}

function assistantTextOf(line: string): string[] {
  const message = messageOfLine(line);

  return message?.role === "assistant" ? [extractContent(message)] : [];
}

const nonEmpty = (texts: string[]) => texts.filter((text) => text.trim().length > 0);

/** The main agent's lines after the turn's prompt; a subagent's lines are its own work. */
function turnOf(lines: readonly string[]): string[] {
  const start = lines.findLastIndex(isPromptLine);

  return lines.slice(start + 1).filter((line) => entryOf(line)?.isSidechain !== true);
}

function withoutFinalReply(texts: string[], finalReply: string): string[] {
  return texts.at(-1)?.trim() === finalReply.trim() ? texts.slice(0, -1) : texts;
}

/** For an agent that hands over only parsed messages (opencode): no thinking, text alone. */
export function messagesNarration(
  messages: Message[],
  finalReply: string
): TurnNarration {
  const prompt = messages.findLastIndex((m) => m.role === "user");
  const texts = messages
    .slice(prompt + 1)
    .filter((m) => m.role === "assistant")
    .map(extractContent);

  return { narration: withoutFinalReply(nonEmpty(texts), finalReply), thinking: [] };
}

export function turnNarration(
  lines: readonly string[],
  finalReply: string
): TurnNarration {
  const turn = turnOf(lines);

  return {
    narration: withoutFinalReply(nonEmpty(turn.flatMap(assistantTextOf)), finalReply),
    thinking: nonEmpty(turn.flatMap((line) => thinkingOf(entryOf(line) ?? {}))),
  };
}
