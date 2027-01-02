/**
 * When a model is asked about a use of a skill. Everything follows from the
 * checks already recorded: each clean one doubles the uses until the next, and
 * a fault of the skill, a change of its files or clear evidence brings it back.
 */

import type { LoggedEvent } from "../bronze/events";

/** Even a skill that never failed is looked at again this often: what it describes changes around it. */
const MAX_USES_BETWEEN = 32;

export type DueReason = "new" | "changed" | "trouble" | "evidence" | "interval";

/** What became of a use: only a judged one counts as a check of the skill. */
export type CheckOutcome =
  "judged" | "not-due" | "over-limit" | "failed" | "refused" | "forgotten";

const isJudged = (check: LoggedEvent) => check.outcome === "judged";

const blamesSkill = (check: LoggedEvent) => check.cause === "skill";

/** `checks` are this skill's recorded uses, oldest first, the one in question not among them. */
export function dueReason(
  checks: readonly LoggedEvent[],
  hash: string | null,
  hasClearEvidence: boolean
): DueReason | null {
  const judged = checks.filter(isJudged);
  const last = judged.at(-1);
  if (!last) return "new";

  if (last.hash !== hash) return "changed";

  if (blamesSkill(last)) return "trouble";

  if (hasClearEvidence) return "evidence";
  const dirty = judged.findLastIndex((c) => blamesSkill(c) || c.hash !== hash);
  const clean = judged.length - 1 - dirty;
  const usesSince = checks.length - checks.lastIndexOf(last);

  return usesSince >= Math.min(2 ** clean, MAX_USES_BETWEEN) ? "interval" : null;
}

const ASKED: readonly unknown[] = ["judged", "failed", "refused"];
const DAY_MS = 86_400_000;

/** How many times a model was asked in the last day, whatever came of it. */
export function askedToday(checks: readonly LoggedEvent[], now: Date): number {
  const since = new Date(now.getTime() - DAY_MS).toISOString();

  return checks.filter((c) => c.ts > since && ASKED.includes(c.outcome)).length;
}

/** What must hold before a suggestion may be shown unasked; nothing acts on it yet. */
export const SPEAK_BAR = { labelled: 20, right: 0.9 } as const;

export type SpeakVerdict = "too early" | "met" | "not met";

export function speakVerdict(right: number, wrong: number): SpeakVerdict {
  if (right + wrong < SPEAK_BAR.labelled) return "too early";

  return right / (right + wrong) >= SPEAK_BAR.right ? "met" : "not met";
}
