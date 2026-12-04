/** pal cli skill backtest — score regex skill triggers against past prompts before they act. */

import { userTurnsSince } from "../bronze/evidence";
import { readSkillIndex, type SkillIndex } from "../context/skill-match";
import { isRegexTrigger } from "../context/skill-regex";
import {
  backtestRegexTriggers,
  MIN_SETTLED,
  MIN_USED_SHARE,
  type RegexTriggerRow,
} from "../context/skill-regex-backtest";
import { hintEvidence, skillHintsSince } from "../silver/skill-hints";
import { leaf, UsageError } from "../tools/lib/command";

const DAY_MS = 86_400_000;

function parseCandidate(raw: string): [string, string] {
  const at = raw.indexOf("=");
  const skill = raw.slice(0, at).trim();
  const trigger = raw.slice(at + 1).trim();
  if (at < 1 || !skill || !isRegexTrigger(trigger))
    throw new UsageError(`--trigger must be <skill>=/pattern/flags, got "${raw}"`);

  return [skill, trigger];
}

/** The installed index with each candidate added to its skill's triggers. */
export function withCandidates(index: SkillIndex | null, raw: string[]): SkillIndex {
  const skills = structuredClone(index?.skills ?? {});

  for (const [skill, trigger] of raw.map(parseCandidate)) {
    const entry = skills[skill] ?? { name: skill, description: "" };
    skills[skill] = { ...entry, triggers: [...(entry.triggers ?? []), trigger] };
  }

  return { skills };
}

function sinceDays(days: string | undefined): Date {
  if (days === undefined) return new Date(0);
  const parsed = Number(days);
  if (!Number.isInteger(parsed) || parsed < 1)
    throw new UsageError(`--days must be a whole number of days, got "${days}"`);

  return new Date(Date.now() - parsed * DAY_MS);
}

export function formatRow(row: RegexTriggerRow): string {
  if (row.error) return `${row.skill} ${row.trigger}: skipped, ${row.error}`;

  return `${row.skill} ${row.trigger}: ${row.fires} would fire, ${row.used} used, ${row.misfired} misfired, ${row.open} open, ${row.alsoHinted} already hinted by a phrase (phrase hints: ${row.phraseHintsUsed}/${row.phraseHints} used); ${verdictOf(row)}`;
}

function verdictOf(row: RegexTriggerRow): string {
  if (row.passes) return "passes the bar";

  return `below the bar (${MIN_SETTLED}+ settled hints, ${MIN_USED_SHARE * 100}%+ used)`;
}

function backtest(values: { trigger?: string[]; days?: string; json?: boolean }): number {
  const index = withCandidates(readSkillIndex(), values.trigger ?? []);
  const since = sinceDays(values.days);
  const now = new Date();
  const rows = backtestRegexTriggers({
    prompts: userTurnsSince(since),
    index,
    hints: skillHintsSince(since, now),
    evidence: hintEvidence(since, now),
  });

  if (values.json) console.log(JSON.stringify(rows, null, 2));
  else if (rows.length === 0)
    console.log("No regex triggers in the skill index; pass one with --trigger.");
  else for (const row of rows) console.log(formatRow(row));

  return 0;
}

export const skillBacktestCommand = leaf({
  summary: "Replay past prompts through every regex skill trigger and score its hints",
  details: `Regex triggers run in shadow: they never show a hint until a backtest says they help. A trigger passes with at least ${MIN_SETTLED} settled hints, ${MIN_USED_SHARE * 100}% or more of them used. Each row counts the prompts a trigger would have fired on, and how many of those the agent then followed with that skill (used), did not (misfired) or has not settled yet (open). It reads the prompt text kept on this machine.`,
  options: {
    trigger: {
      type: "string",
      multiple: true,
      value: "<skill>=/pattern/flags",
      description: "A candidate regex trigger to score as well; repeatable",
    },
    days: { type: "string", value: "<n>", description: "Days of history (default all)" },
    json: { type: "boolean", description: "Machine-readable output" },
  },
  run: ({ values }) => backtest(values),
});
