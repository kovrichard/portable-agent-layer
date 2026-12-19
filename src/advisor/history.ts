/**
 * One session's conversation, cut to a size the advisor model can read: every
 * user message and the recent tail stay whole, older tool traffic is shortened,
 * and only then are the oldest tool entries dropped.
 */

type EntryKind =
  "user" | "assistant" | "tool_call" | "tool_result" | "advice" | "context";

export interface AdvisorEntry {
  kind: EntryKind;
  text: string;
}

export interface HistoryLimits {
  budgetChars: number;
  recentEntries: number;
  recentEntryChars: number;
  olderToolChars: number;
  messageChars: number;
}

const DEFAULT_LIMITS: HistoryLimits = {
  // 2026-12-19: ~0.5 USD per 100k chars on Fable 5.2 (two live calls); 240k keeps a call under ~1.7 USD
  budgetChars: 240_000,
  recentEntries: 40,
  recentEntryChars: 12_000,
  olderToolChars: 1_500,
  messageChars: 20_000,
};

export interface FittedHistory {
  text: string;
  entries: number;
  sentChars: number;
  trimmedEntries: number;
  omittedEntries: number;
}

const LABELS: Record<EntryKind, string> = {
  user: "USER",
  assistant: "AGENT",
  tool_call: "TOOL CALL",
  tool_result: "TOOL RESULT",
  advice: "ADVISOR RESULT (your earlier advice)",
  context: "INJECTED CONTEXT",
};

const ALWAYS_KEPT: ReadonlySet<EntryKind> = new Set(["user", "advice"]);

const KEPT_OPENING = 3;

export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const half = Math.floor(max / 2);
  const cut = text.length - 2 * half;

  return `${text.slice(0, half)}\n[… ${cut} chars cut …]\n${text.slice(-half)}`;
}

const isMessage = (entry: AdvisorEntry) =>
  ALWAYS_KEPT.has(entry.kind) || entry.kind === "assistant";

function capFor(entry: AdvisorEntry, recent: boolean, limits: HistoryLimits): number {
  if (isMessage(entry)) return limits.messageChars;

  return recent ? limits.recentEntryChars : limits.olderToolChars;
}

function capped(entries: AdvisorEntry[], limits: HistoryLimits) {
  const recentFrom = entries.length - limits.recentEntries;

  return entries.map((entry, index) => {
    const text = shorten(entry.text, capFor(entry, index >= recentFrom, limits));

    return { ...entry, text, trimmed: text !== entry.text };
  });
}

const rendered = (entry: AdvisorEntry) => `## ${LABELS[entry.kind]}\n${entry.text}`;

function droppable(entries: AdvisorEntry[], limits: HistoryLimits): number[] {
  const recentFrom = entries.length - limits.recentEntries;

  return entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ index }) => index >= KEPT_OPENING && index < recentFrom)
    .filter(({ entry }) => !ALWAYS_KEPT.has(entry.kind))
    .map(({ index }) => index);
}

function withGapMarkers(entries: AdvisorEntry[], dropped: Set<number>): string[] {
  const blocks: string[] = [];
  let gap = 0;

  entries.forEach((entry, index) => {
    if (dropped.has(index)) {
      gap += 1;

      return;
    }

    if (gap > 0) blocks.push(`[… ${gap} older entries omitted …]`);
    gap = 0;
    blocks.push(rendered(entry));
  });

  return blocks;
}

function dropOldest(entries: AdvisorEntry[], limits: HistoryLimits): Set<number> {
  const sizes = entries.map((entry) => rendered(entry).length + 2);
  let total = sizes.reduce((sum, size) => sum + size, 0);
  const dropped = new Set<number>();

  for (const index of droppable(entries, limits)) {
    if (total <= limits.budgetChars) break;
    dropped.add(index);
    total -= sizes[index] ?? 0;
  }

  return dropped;
}

export function fitHistory(
  entries: AdvisorEntry[],
  limits: HistoryLimits = DEFAULT_LIMITS
): FittedHistory {
  const shortened = capped(entries, limits);
  const dropped = dropOldest(shortened, limits);
  const text = withGapMarkers(shortened, dropped).join("\n\n");

  return {
    text,
    entries: entries.length,
    sentChars: text.length,
    trimmedEntries: shortened.filter(
      (entry, index) => entry.trimmed && !dropped.has(index)
    ).length,
    omittedEntries: dropped.size,
  };
}
