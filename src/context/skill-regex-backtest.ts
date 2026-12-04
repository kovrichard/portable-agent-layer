/**
 * Replays past prompts through each regex skill trigger and scores the hints it
 * would have shown against what the agent did next, the way silver scores real hints.
 */

import {
  type Evidence,
  nextPromptTs,
  type SkillHint,
  verdictOf,
} from "../silver/skill-hints";
import { compileRegexTrigger, isRegexTrigger, MAX_PROMPT_CHARS } from "./skill-regex";

interface ReplayedPrompt {
  ts: string;
  session: string | null;
  text: string | null;
}

interface Indexed {
  skills?: Record<string, { name: string; triggers?: string[] }>;
}

export interface RegexTriggerRow {
  skill: string;
  trigger: string;
  error: string | null;
  fires: number;
  used: number;
  misfired: number;
  open: number;
  alsoHinted: number;
  phraseHints: number;
  phraseHintsUsed: number;
  passes: boolean;
}

export interface BacktestInput {
  prompts: ReplayedPrompt[];
  index: Indexed;
  hints: SkillHint[];
  evidence: Evidence;
}

function hintedOnPrompt(
  skill: string,
  prompt: ReplayedPrompt,
  { hints, evidence }: BacktestInput
): boolean {
  const next = nextPromptTs(prompt.session, prompt.ts, evidence);

  return hints.some(
    (h) =>
      h.skill === skill &&
      h.session === prompt.session &&
      h.ts >= prompt.ts &&
      (next === undefined || h.ts < next)
  );
}

// 2026-12-04: the maintainer's pass bar, set before any backtest: a trigger needs this many settled hints to be judged
export const MIN_SETTLED = 5;
// 2026-12-04: and at least this share of its settled hints followed by the skill
export const MIN_USED_SHARE = 0.5;

/** Whether a trigger may leave shadow; open hints are no evidence either way. */
export function passesBar({ used, misfired }: RegexTriggerRow): boolean {
  const settled = used + misfired;

  return settled >= MIN_SETTLED && used / settled >= MIN_USED_SHARE;
}

function emptyRow(skill: string, trigger: string, input: BacktestInput): RegexTriggerRow {
  const own = input.hints.filter((h) => h.skill === skill);

  return {
    skill,
    trigger,
    error: null,
    fires: 0,
    used: 0,
    misfired: 0,
    open: 0,
    alsoHinted: 0,
    phraseHints: own.length,
    phraseHintsUsed: own.filter((h) => h.verdict === "used").length,
    passes: false,
  };
}

function scoreTrigger(skill: string, trigger: string, input: BacktestInput) {
  const row = emptyRow(skill, trigger, input);
  const compiled = compileRegexTrigger(trigger);
  if ("error" in compiled) return { ...row, error: compiled.error };

  for (const prompt of input.prompts) {
    if (
      prompt.text === null ||
      !compiled.regex.test(prompt.text.slice(0, MAX_PROMPT_CHARS))
    )
      continue;
    row.fires++;
    row[verdictOf({ ...prompt, skill }, input.evidence)]++;

    if (hintedOnPrompt(skill, prompt, input)) row.alsoHinted++;
  }

  return { ...row, passes: passesBar(row) };
}

/** One row per regex trigger in the index, in index order. */
export function backtestRegexTriggers(input: BacktestInput): RegexTriggerRow[] {
  return Object.values(input.index.skills ?? {}).flatMap((entry) =>
    (entry.triggers ?? [])
      .filter(isRegexTrigger)
      .map((trigger) => scoreTrigger(entry.name, trigger, input))
  );
}
