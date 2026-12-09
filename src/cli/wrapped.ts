import { readSkillIndex } from "../context/skill-match";
import { shippedSkillNames } from "../context/skill-origin";
import { knownMachines, machineNameAt } from "../silver/machines";
import { leaf, UsageError } from "../tools/lib/command";
import { wrappedAgents } from "../tools/lib/wrapped/agents";
import { wrappedAnswers } from "../tools/lib/wrapped/answers";
import { wrappedHabits } from "../tools/lib/wrapped/habits";
import { wrappedMachines } from "../tools/lib/wrapped/machines";
import { wrappedPal } from "../tools/lib/wrapped/pal";
import { wrappedRecords } from "../tools/lib/wrapped/records";
import {
  agentsLines,
  answersLines,
  habitsLines,
  machinesLines,
  palLines,
  recordsLines,
  totalsLines,
} from "../tools/lib/wrapped/render";
import { wrappedTotals } from "../tools/lib/wrapped/totals";
import { onlyMachine, yearOf } from "../tools/lib/wrapped/year";
import { MACHINE_OPTION, machineOption } from "./machine-option";
import { createStyle, type Style } from "./ui/style";
import { richWrappedLines, type Wrapped } from "./wrapped-render";

function yearFrom(value: string | undefined): number {
  if (value === undefined) return new Date().getFullYear();

  if (!/^\d{4}$/.test(value)) throw new UsageError(`--year takes a year, got: ${value}`);

  return Number(value);
}

const titleOf = (year: number, machine?: string) =>
  machine ? `PAL Wrapped ${year} · ${machine}` : `PAL Wrapped ${year}`;

function plainLines(w: Wrapped): string[] {
  return [
    `\n  ${titleOf(w.year, w.machine)}`,
    ...totalsLines(w.totals),
    ...recordsLines(w.records),
    ...habitsLines(w.habits),
    ...agentsLines(w.agents),
    ...answersLines(w.answers),
    ...machinesLines(w.machines),
    ...palLines(w.pal),
  ];
}

export function wrappedLines(style: Style, year: number, machineName?: string): string[] {
  const machines = knownMachines();
  const machine = machineOption(machineName, machines);
  const label = machine && machineNameAt(machines, machine, new Date().toISOString());
  const all = yearOf(year);
  const { events, hours, turns, questions } = machine ? onlyMachine(all, machine) : all;

  if (events.length === 0)
    return [`\n  ${titleOf(year, label)}`, `\n  No events logged in ${year}\n`];
  const nameOf = (id: string) => machineNameAt(machines, id, new Date().toISOString());
  const wrapped: Wrapped = {
    year,
    machine: label,
    machines: machine ? [] : wrappedMachines(all, nameOf),
    totals: wrappedTotals(events, hours),
    records: wrappedRecords(events, turns),
    habits: wrappedHabits(events),
    agents: wrappedAgents(events, hours),
    answers: wrappedAnswers(questions),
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
    machine: MACHINE_OPTION,
  },
  run: ({ values }) => {
    for (const line of wrappedLines(createStyle(), yearFrom(values.year), values.machine))
      console.log(line);
  },
});
