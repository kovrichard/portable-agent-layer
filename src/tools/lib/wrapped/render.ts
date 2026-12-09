import { SKILL_ORIGIN_LABELS } from "../../../context/skill-origin";
import { labelOfRuntime } from "../../../core/agent-registry";
import type { CostTotals } from "../cost-report";
import { count, counted, days, row, tallyLabel } from "../report-rows";
import { fmtDuration } from "../session-usage";
import { fmtCost } from "../token-report";
import type { RuntimeCost, WrappedAgents } from "./agents";
import type { WrappedHabits } from "./habits";
import type { MachineYear } from "./machines";
import type { SkillGroup, SkillsNeverUsed, WrappedPal } from "./pal";
import type { Best, WrappedRecords } from "./records";
import type { WrappedTotals } from "./totals";
import type { Tally } from "./year";

function recordRow(
  label: string,
  record: Best | null,
  format: (value: number) => string
): string {
  const value =
    record === null ? "unknown" : `${format(record.value)}  (${record.label})`;

  return `    ${label.padEnd(36)} ${value}`;
}

export interface RecordEntry {
  label: string;
  record: Best | null;
  format: (value: number) => string;
}

export function recordEntries(records: WrappedRecords): RecordEntry[] {
  return [
    { label: "longest streak", record: records.longestStreak, format: days },
    {
      label: "longest agent-alone run",
      record: records.longestAgentRun,
      format: (sec) => fmtDuration(sec * 1000),
    },
    { label: "most commits in a day", record: records.commitsInADay, format: count },
    {
      label: "biggest tool burst",
      record: records.biggestToolBurst,
      format: (n) => `${count(n)} tool calls`,
    },
    { label: "most expensive turn", record: records.mostExpensiveTurn, format: fmtCost },
    { label: "longest project", record: records.longestProject, format: days },
    {
      label: "most projects registered in a day",
      record: records.projectsRegisteredInADay,
      format: count,
    },
  ];
}

export function recordsLines(records: WrappedRecords): string[] {
  return [
    "\n  Records\n",
    ...recordEntries(records).map((e) => recordRow(e.label, e.record, e.format)),
  ];
}

const percent = (share: number | null) =>
  share === null ? "unknown" : `${Math.round(share * 100)}%`;

const hours = (n: number) => `${count(n)} active ${n === 1 ? "hour" : "hours"}`;

function busiestLabel(best: Best | null, unit: (n: number) => string): string {
  return best === null ? "unknown" : `${best.label}  (${unit(best.value)})`;
}

export function habitsLines(habits: WrappedHabits): string[] {
  return [
    "\n  Habits\n",
    row(
      "most active hour",
      busiestLabel(habits.mostActiveHour, (n) => `active on ${days(n)}`)
    ),
    row("most active weekday", busiestLabel(habits.mostActiveWeekday, hours)),
    row("most active month", busiestLabel(habits.mostActiveMonth, hours)),
    row("at night (22-06)", percent(habits.nightShare)),
    row("on weekends", percent(habits.weekendShare)),
    row("messages by channel", tallyLabel(habits.channels)),
    row("skimmed replies", percent(habits.skimRate)),
    row("corrections", percent(habits.correctionRate)),
  ];
}

/** The agent's multiple-choice questions that offered a recommended option, by how they were answered. */
export function answersLines(answers: Tally[]): string[] {
  const total = answers.reduce((sum, a) => sum + a.count, 0);
  const rows = answers.map((a) =>
    row(a.name, `${percent(a.count / total)}  (${count(a.count)} of ${count(total)})`)
  );

  return ["\n  Your answers\n", ...(rows.length > 0 ? rows : [row("questions", "none")])];
}

function neverUsedLines(never: SkillsNeverUsed | null): string[] {
  if (never === null) return [row("skills never used", "unknown")];
  const summary = `${count(never.names.length)} of ${count(never.installed)} since ${never.since}`;
  const names = never.names.length > 0 ? [row("", never.names.join(", "))] : [];

  return [row("skills never used", summary), ...names];
}

const groupLabel = (group: SkillGroup) => `  ${SKILL_ORIGIN_LABELS[group.origin]}`;

function usedByOriginLines(groups: SkillGroup[]): string[] {
  return groups.map((group) =>
    row(groupLabel(group), group.used.length > 0 ? tallyLabel(group.used) : "none")
  );
}

function neverUsedByOriginLines(groups: SkillGroup[]): string[] {
  return groups.flatMap(({ origin, neverUsed }) => {
    if (neverUsed === null) return [];
    const summary = `${count(neverUsed.names.length)} of ${count(neverUsed.installed)}`;
    const names = neverUsed.names.length > 0 ? `: ${neverUsed.names.join(", ")}` : "";

    return [row(`  ${SKILL_ORIGIN_LABELS[origin]}`, `${summary}${names}`)];
  });
}

/** Nothing logs a steering rule being approved yet. */
export function palLines(pal: WrappedPal): string[] {
  const onTime = pal.promisesOnTime;

  return [
    "\n  PAL\n",
    row("skills used", tallyLabel(pal.skillsUsed)),
    ...usedByOriginLines(pal.skillGroups),
    ...neverUsedLines(pal.skillsNeverUsed),
    ...neverUsedByOriginLines(pal.skillGroups),
    row("rules approved", "unknown"),
    row(
      "promises on time",
      onTime === null ? "unknown" : `${count(onTime)} of ${count(pal.promisesKept)}`
    ),
  ];
}

function tokensLabel(totals: WrappedTotals): string {
  const unknown = totals.callsWithoutTokens;

  return unknown > 0
    ? `${count(totals.tokens)} + ${count(unknown)} calls without counts`
    : count(totals.tokens);
}

function apiEquivalentLabel(cost: CostTotals): string {
  const priced = fmtCost(cost.apiEquivalent);

  return cost.unpriced > 0
    ? `${priced} + ${count(cost.unpriced)} unpriced calls`
    : priced;
}

const paidLabel = (paid: number | null) => (paid === null ? "unknown" : fmtCost(paid));

function runtimeCostLabel({ runtime, calls, cost }: RuntimeCost): string {
  const api = cost.unpriced === calls ? "unknown" : apiEquivalentLabel(cost);

  return `${labelOfRuntime(runtime)}  API-equivalent ${api}, paid ${paidLabel(cost.paid)}`;
}

const labelled = (tallies: Tally[]) =>
  tallies.map((t) => ({ ...t, name: labelOfRuntime(t.name) }));

/** No agent reports which of Cursor's lines a human typed yet. */
export function agentsLines(agents: WrappedAgents): string[] {
  const [first, ...rest] = agents.costs.map(runtimeCostLabel);

  return [
    "\n  Agents\n",
    row("messages by agent", tallyLabel(labelled(agents.messages))),
    row("cost by agent", first ?? "unknown"),
    ...rest.map((label) => row("", label)),
    row("Cursor human vs AI", "unknown"),
  ];
}

export function machinesLines(machines: MachineYear[]): string[] {
  if (machines.length < 2) return [];

  return [
    "\n  Machines\n",
    ...machines.map((m) =>
      row(
        m.name,
        `${counted(m.sessions, "session")}, API-equivalent ${fmtCost(m.apiEquivalent)}`
      )
    ),
  ];
}

export function totalsLines(totals: WrappedTotals): string[] {
  return [
    "\n  Totals\n",
    row("projects", count(totals.projects)),
    row("sessions", count(totals.sessions)),
    row("commits", count(totals.commits)),
    row("tokens", tokensLabel(totals)),
    row("API-equivalent", apiEquivalentLabel(totals.cost)),
    row("paid", paidLabel(totals.cost.paid)),
  ];
}
