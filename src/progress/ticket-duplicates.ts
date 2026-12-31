/**
 * Open tickets that likely say the same thing, found without a model: the same
 * title, the same text once case, spacing and punctuation are set aside, or
 * mostly the same words. Merging stays the person's call.
 */

import type { Isc } from "./isc-line";

// 2026-12-18: shadow default for word overlap (Jaccard); tune once real duplicates are reviewed (T11)
const MOSTLY_SAME = 0.6;

export interface DuplicatePair {
  keep: string;
  drop: string;
  why: "same title" | "same text" | "mostly the same words";
}

const normalized = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\s]/gu, " ")
    .replaceAll(/\s+/g, " ")
    .trim();

const words = (text: string) => new Set(normalized(text).split(" ").filter(Boolean));

function overlap(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  const shared = [...left].filter((word) => right.has(word)).length;
  const all = new Set([...left, ...right]).size;

  return all === 0 ? 0 : shared / all;
}

function reason(a: Isc, b: Isc): DuplicatePair["why"] | null {
  if (a.title && b.title && normalized(a.title) === normalized(b.title))
    return "same title";

  if (normalized(a.text) === normalized(b.text)) return "same text";

  return overlap(a.text, b.text) >= MOSTLY_SAME ? "mostly the same words" : null;
}

/** Each likely pair once, the earlier-listed ticket as the one to keep. */
export function duplicateTickets(tickets: Isc[]): DuplicatePair[] {
  const open = tickets.filter((t) => t.status === "open");

  return open.flatMap((keep, i) =>
    open.slice(i + 1).flatMap((drop) => {
      const why = reason(keep, drop);

      return why ? [{ keep: keep.id, drop: drop.id, why }] : [];
    })
  );
}
