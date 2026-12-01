import { readSkillIndex } from "../context/skill-match";
import { shippedSkillNames } from "../context/skill-origin";
import { leaf, UsageError } from "../tools/lib/command";
import { wrappedAgents } from "../tools/lib/wrapped/agents";
import { wrappedHabits } from "../tools/lib/wrapped/habits";
import { wrappedPal } from "../tools/lib/wrapped/pal";
import { wrappedRecords } from "../tools/lib/wrapped/records";
import {
  agentsLines,
  habitsLines,
  palLines,
  recordsLines,
  totalsLines,
} from "../tools/lib/wrapped/render";
import { wrappedTotals } from "../tools/lib/wrapped/totals";
import { eventsOfYear } from "../tools/lib/wrapped/year";
import { createStyle, type Style } from "./ui/style";
import { richWrappedLines, type Wrapped } from "./wrapped-render";

function yearFrom(value: string | undefined): number {
  if (value === undefined) return new Date().getFullYear();

  if (!/^\d{4}$/.test(value)) throw new UsageError(`--year takes a year, got: ${value}`);

  return Number(value);
}

function plainLines(w: Wrapped): string[] {
  return [
    `\n  PAL Wrapped ${w.year}`,
    ...totalsLines(w.totals),
    ...recordsLines(w.records),
    ...habitsLines(w.habits),
    ...agentsLines(w.agents),
    ...palLines(w.pal),
  ];
}

export function wrappedLines(style: Style, year: number): string[] {
  const events = eventsOfYear(year);

  if (events.length === 0)
    return [`\n  PAL Wrapped ${year}`, `\n  No events logged in ${year}\n`];
  const wrapped: Wrapped = {
    year,
    totals: wrappedTotals(events),
    records: wrappedRecords(events),
    habits: wrappedHabits(events),
    agents: wrappedAgents(events),
    pal: wrappedPal(events, readSkillIndex(), shippedSkillNames()),
  };

  return style.term.rich ? richWrappedLines(style, wrapped) : plainLines(wrapped);
}

export const wrappedCommand = leaf({
  summary: "A year of your work in numbers, read from the event log",
  options: {
    year: {
      type: "string",
      value: "<yyyy>",
      description: "Which year (default: this one)",
    },
  },
  run: ({ values }) => {
    for (const line of wrappedLines(createStyle(), yearFrom(values.year)))
      console.log(line);
  },
});
