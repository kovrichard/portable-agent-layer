import { count } from "../report-rows";
import type { Footprint, FootprintRow } from "./footprint";

export const CHARS_PER_TOKEN = 4;

function numbers(chars: number): string {
  const tokens = Math.round(chars / CHARS_PER_TOKEN);

  return `${count(Math.round(chars)).padStart(10)} ${count(tokens).padStart(9)}`;
}

function rowLine(row: FootprintRow): string {
  return `  ${numbers(row.charsPerSession)}  ${row.source}  (${row.note})`;
}

function hookNote(footprint: Footprint): string {
  if (footprint.hookSince === null)
    return "  Hook output is recorded from this version on; no hook runs measured yet.";

  return `  Hook output measured over ${count(footprint.hookSessions)} sessions since ${footprint.hookSince}: only the text the model reads.`;
}

function leftOutNote({ leftOut }: Footprint): string[] {
  if (leftOut.length === 0) return [];
  const hooks = leftOut.map(({ hook, runs }) => `${hook} ${count(runs)}`).join(", ");

  return [
    `  Left out: older runs that do not say how much of their output that was (${hooks}).`,
  ];
}

export interface MachineFootprint {
  name: string;
  charsPerSession: number;
}

/** Session start and hooks per machine; listings are sized today, so they are the same everywhere. */
export function machineFootprintLines(machines: MachineFootprint[]): string[] {
  if (machines.length < 2) return [];

  return [
    "\n  Per machine: session start and hook output\n",
    ...machines
      .toSorted((a, b) => b.charsPerSession - a.charsPerSession)
      .map((m) => `  ${numbers(m.charsPerSession)}  ${m.name}`),
  ];
}

export function footprintLines(footprint: Footprint, days: number): string[] {
  const total = footprint.rows.reduce((sum, row) => sum + row.charsPerSession, 0);

  return [
    `\n  What PAL adds to an agent's context per session, last ${days} days, largest first\n`,
    `  ${"chars".padStart(10)} ${"~tokens".padStart(9)}  source`,
    ...footprint.rows.map(rowLine),
    `  ${numbers(total)}  Total`,
    "",
    hookNote(footprint),
    ...leftOutNote(footprint),
    `  ~tokens is chars / ${CHARS_PER_TOKEN}. The agent resends all of it on every later turn.`,
  ];
}
