import { SKILL_ORIGIN_LABELS, type SkillOrigin } from "../context/skill-origin";
import { labelOfRuntime } from "../core/agent-registry";
import { count, counted } from "../tools/lib/report-rows";
import { fmtCost } from "../tools/lib/token-report";
import type { WrappedAgents } from "../tools/lib/wrapped/agents";
import type { WrappedHabits } from "../tools/lib/wrapped/habits";
import type { MachineYear } from "../tools/lib/wrapped/machines";
import type { SkillGroup, WrappedPal } from "../tools/lib/wrapped/pal";
import type { Best, WrappedRecords } from "../tools/lib/wrapped/records";
import { recordEntries } from "../tools/lib/wrapped/render";
import type { WrappedTotals } from "../tools/lib/wrapped/totals";
import type { Tally } from "../tools/lib/wrapped/year";
import { columns, hbar, sparkline } from "./ui/chart";
import { box } from "./ui/rail";
import { PALETTE, type Rgb, type Style, visibleWidth } from "./ui/style";
import { wrapWords } from "./ui/wrap";

export interface Wrapped {
  year: number;
  /** The one machine this year is about, or undefined for every machine. */
  machine?: string;
  machines: MachineYear[];
  totals: WrappedTotals;
  records: WrappedRecords;
  habits: WrappedHabits;
  agents: WrappedAgents;
  answers: Tally[];
  pal: WrappedPal;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const BAR_WIDTH = 24;
const TOP_SKILLS = 8;

const ORIGIN_COLORS: Record<SkillOrigin, Rgb> = {
  pal: PALETTE.violet,
  personal: PALETTE.green,
  other: PALETTE.dim,
};

const UNITS: readonly (readonly [number, string])[] = [
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "k"],
];

export function compact(n: number): string {
  if (n < 10_000) return count(Math.round(n));
  const [divisor, unit] = UNITS.find(([size]) => n >= size) ?? [1, ""];

  return `${(n / divisor).toFixed(1).replace(/\.0$/, "")}${unit}`;
}

const dollars = (n: number) => `$${compact(n)}`;

const pct = (share: number) =>
  `${share < 0.01 && share > 0 ? "<1" : Math.round(share * 100)}%`;

function heading(style: Style, title: string, subtitle = ""): string[] {
  const tail = subtitle ? `  ${style.dim(subtitle)}` : "";

  return [
    "",
    `  ${style.paint(PALETTE.violet, style.glyph.sparkle)} ${style.bold(title)}${tail}`,
    "",
  ];
}

function titleLines(style: Style, w: Wrapped): string[] {
  const rule = style.term.unicode ? "━" : "=";
  const title = w.machine
    ? `PAL Wrapped ${w.year} · ${w.machine}`
    : `PAL Wrapped ${w.year}`;
  const tagline = `${count(w.totals.sessions)} sessions across ${count(w.totals.projects)} projects`;

  return [
    "",
    `  ${style.bold(style.gradient(title))}`,
    `  ${style.gradient(rule.repeat(visibleWidth(title)))}`,
    `  ${style.soft("Your year with your agents")} ${style.dim(style.glyph.dot)} ${style.dim(tagline)}`,
    "",
  ];
}

function heroCard(style: Style, totals: WrappedTotals): string[] {
  const cells = [
    [compact(totals.sessions), "sessions", PALETTE.violet],
    [compact(totals.commits), "commits", PALETTE.indigo],
    [compact(totals.tokens), "tokens", PALETTE.cyan],
    [dollars(totals.cost.apiEquivalent), "API value", PALETTE.green],
  ] as const;
  const cell = (text: string) => text.padEnd(12);

  return box(
    style,
    [
      "",
      cells
        .map(([value, , color]) => style.bold(style.paint(color, cell(value))))
        .join(""),
      cells.map(([, label]) => style.dim(cell(label))).join(""),
      "",
    ],
    52
  );
}

function monthLabel(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
}

function monthsSection(style: Style, habits: WrappedHabits): string[] {
  if (habits.months.length === 0) return [];
  const busiest = habits.mostActiveMonth;
  const caption = busiest
    ? `${monthLabel(busiest.label)} was your busiest month: ${count(busiest.value)} active hours`
    : "";

  return [
    ...heading(style, "Your year, month by month", "active hours"),
    ...columns(
      style,
      habits.months.map((m) => m.count),
      6
    ).map((row) => `    ${row}`),
    `    ${style.dim(habits.months.map((m) => monthLabel(m.name)).join(" "))}`,
    "",
    `    ${style.soft(caption)}`,
  ];
}

/** Labels under a sparkline drawn two cells per hour. */
function hourAxis(style: Style): string {
  const axis = [0, 6, 12, 18, 23].reduce(
    (line, hour) => line.padEnd(hour * 2) + String(hour).padStart(2, "0"),
    ""
  );

  return `    ${style.dim(axis)}`;
}

const activeHours = (n: number) => `${count(n)}h`;

function weekdayRows(style: Style, weekdays: Tally[]): string[] {
  const max = Math.max(0, ...weekdays.map((d) => d.count));

  return weekdays.map(
    (d) =>
      `    ${style.soft(d.name)}  ${hbar(style, d.count, max, BAR_WIDTH)}  ${style.dim(activeHours(d.count))}`
  );
}

function rhythmCaption(habits: WrappedHabits): string {
  const parts = [
    habits.mostActiveHour && `peak at ${habits.mostActiveHour.label}`,
    habits.mostActiveWeekday && `${habits.mostActiveWeekday.label} is your day`,
    habits.nightShare !== null && `${pct(habits.nightShare)} after 22:00`,
    habits.weekendShare !== null && `${pct(habits.weekendShare)} on weekends`,
  ];

  return parts.filter(Boolean).join(" · ");
}

function rhythmSection(style: Style, habits: WrappedHabits): string[] {
  if (habits.hours.every((h) => h === 0)) return [];

  return [
    ...heading(style, "When you work", "active days per hour, active hours per weekday"),
    `    ${sparkline(style, habits.hours, 2)}`,
    hourAxis(style),
    "",
    ...weekdayRows(style, habits.weekdays),
    "",
    `    ${style.soft(rhythmCaption(habits))}`,
  ];
}

function recordLine(style: Style, label: string, record: Best, value: string): string {
  return `    ${style.bold(style.paint(PALETTE.amber, value.padEnd(18)))}${style.soft(label.padEnd(36))}${style.dim(record.label)}`;
}

function recordsSection(style: Style, records: WrappedRecords): string[] {
  const lines = recordEntries(records).flatMap(({ label, record, format }) =>
    record === null ? [] : [recordLine(style, label, record, format(record.value))]
  );

  return lines.length === 0 ? [] : [...heading(style, "Records"), ...lines];
}

function shareRows(
  style: Style,
  tallies: Tally[],
  labelOf: (name: string) => string
): string[] {
  const total = tallies.reduce((sum, t) => sum + t.count, 0);
  const max = Math.max(0, ...tallies.map((t) => t.count));
  const width = Math.max(0, ...tallies.map((t) => labelOf(t.name).length));

  return tallies.map(
    (t) =>
      `    ${style.soft(labelOf(t.name).padEnd(width))}  ${hbar(style, t.count, max, BAR_WIDTH)}  ${style.bold(pct(t.count / total).padStart(4))}  ${style.dim(count(t.count))}`
  );
}

function agentsSection(style: Style, agents: WrappedAgents): string[] {
  if (agents.messages.length === 0) return [];

  return [
    ...heading(style, "Your agents", "messages you sent"),
    ...shareRows(style, agents.messages, labelOfRuntime),
  ];
}

function answersSection(style: Style, answers: Tally[]): string[] {
  if (answers.length === 0) return [];

  return [
    ...heading(
      style,
      "Your answers",
      "to questions where the agent recommended an option"
    ),
    ...shareRows(style, answers, (name) => name),
  ];
}

function machinesSection(style: Style, machines: MachineYear[]): string[] {
  if (machines.length < 2) return [];
  const max = machines[0]?.sessions ?? 0;
  const width = Math.max(...machines.map((m) => m.name.length));

  return [
    ...heading(style, "Your machines", "sessions and API-equivalent cost"),
    ...machines.map(
      (m) =>
        `    ${style.soft(m.name.padEnd(width))}  ${hbar(style, m.sessions, max, BAR_WIDTH)}  ${style.bold(count(m.sessions).padStart(6))}  ${style.dim(fmtCost(m.apiEquivalent))}`
    ),
  ];
}

function originTag(style: Style, origin: SkillOrigin): string {
  return style.paint(ORIGIN_COLORS[origin], SKILL_ORIGIN_LABELS[origin].padEnd(9));
}

function topSkillRows(style: Style, pal: WrappedPal): string[] {
  const originOf = new Map(
    pal.skillGroups.flatMap((g) => g.used.map((t) => [t.name, g.origin] as const))
  );
  const top = pal.skillsUsed.slice(0, TOP_SKILLS);
  const max = top[0]?.count ?? 0;
  const width = Math.max(0, ...top.map((t) => t.name.length));

  return top.map(
    (t) =>
      `    ${style.soft(t.name.padEnd(width))}  ${originTag(style, originOf.get(t.name) ?? "other")}${hbar(style, t.count, max, 16)}  ${style.dim(count(t.count))}`
  );
}

function groupLine(style: Style, group: SkillGroup): string {
  const loads = group.used.reduce((sum, t) => sum + t.count, 0);
  const installed = group.neverUsed?.installed;
  const usedOf =
    installed === undefined
      ? `${count(group.used.length)} used`
      : `${count(group.used.length)} of ${count(installed)} used`;

  return `    ${originTag(style, group.origin)}${style.bold(usedOf.padEnd(16))}${style.dim(counted(loads, "load"))}`;
}

function neverUsedLines(style: Style, group: SkillGroup): string[] {
  const names = group.neverUsed?.names ?? [];
  if (names.length === 0) return [];
  const lead = `    ${originTag(style, group.origin)}`;
  const pad = " ".repeat(visibleWidth(lead));
  const chunks = wrapWords(
    names.join(", "),
    Math.max(20, style.term.width - visibleWidth(lead) - 2)
  );

  return chunks.map((chunk, i) => `${i === 0 ? lead : pad}${style.dim(chunk.text)}`);
}

function skillsSection(style: Style, pal: WrappedPal): string[] {
  if (pal.skillsUsed.length === 0) return [];
  const never = pal.skillGroups.flatMap((g) => neverUsedLines(style, g));
  const since = pal.skillsNeverUsed?.since;

  return [
    ...heading(style, "Your top skills"),
    ...topSkillRows(style, pal),
    "",
    ...pal.skillGroups.map((g) => groupLine(style, g)),
    `    ${style.dim("other: plugins, the agent's own skills and ones no longer installed")}`,
    ...(never.length > 0
      ? [...heading(style, "Never touched", since ? `since ${since}` : ""), ...never]
      : []),
  ];
}

function archetype(hour: Best | null): string {
  if (hour === null) return "The Builder";
  const h = Number(hour.label.slice(0, 2));

  if (h >= 5 && h < 11) return "The Early Riser";

  if (h >= 11 && h < 17) return "The Daytime Builder";

  if (h >= 17 && h < 23) return "The Evening Builder";

  return "The Night Owl";
}

const seeYouIn = (year: number) => `See you in ${year}.`;

function closingCard(style: Style, w: Wrapped): string[] {
  const streak = w.records.longestStreak;
  const topSkill = w.pal.skillsUsed[0];
  const facts = [
    streak && `${count(streak.value)}-day streak`,
    w.habits.mostActiveHour && `most alive at ${w.habits.mostActiveHour.label}`,
    topSkill && `${topSkill.name} on repeat`,
  ].filter(Boolean);

  return [
    "",
    ...box(
      style,
      [
        "",
        style.dim("Your year in one line"),
        style.bold(style.gradient(archetype(w.habits.mostActiveHour))),
        ...(facts.length > 0 ? [""] : []),
        ...facts.map(
          (fact) =>
            `${style.paint(PALETTE.violet, style.glyph.sparkle)} ${style.soft(String(fact))}`
        ),
        "",
      ],
      52
    ),
    "",
    `  ${style.dim(seeYouIn(w.year + 1))}`,
    "",
  ];
}

export function richWrappedLines(style: Style, w: Wrapped): string[] {
  return [
    ...titleLines(style, w),
    ...heroCard(style, w.totals),
    ...monthsSection(style, w.habits),
    ...rhythmSection(style, w.habits),
    ...recordsSection(style, w.records),
    ...agentsSection(style, w.agents),
    ...answersSection(style, w.answers),
    ...machinesSection(style, w.machines),
    ...skillsSection(style, w.pal),
    ...closingCard(style, w),
  ];
}
