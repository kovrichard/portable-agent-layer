import type { LoggedEvent } from "../bronze/events";
import { shortId } from "../core/identity-store";
import { readSilver, type SilverTable } from "./silver";

export interface MachineName {
  event: string;
  machineId: string;
  label: string;
  os: string;
  since: string;
}

const textOf = (value: unknown) => (typeof value === "string" ? value : "");

function nameOf(event: LoggedEvent): MachineName[] {
  const machineId = textOf(event.machineId);
  const label = textOf(event.label);
  if (!machineId || !label) return [];

  return [{ event: event.id, machineId, label, os: textOf(event.os), since: event.ts }];
}

/** One name per event, oldest first, names given at one moment in the order logged; a backfill two machines both logged counts once. */
function history(parts: MachineName[][]): MachineName[] {
  const byEvent = new Map(parts.flat().map((name) => [name.event, name]));

  return [...byEvent.values()].sort((a, b) => a.since.localeCompare(b.since));
}

export const machineNamesTable: SilverTable<MachineName[], MachineName[]> = {
  name: "machine-names",
  summary: "Every name each synced machine has had, oldest first",
  version: 1,
  window: "all",
  types: ["machine_named"],
  fromMonth: (events) => events.flatMap(nameOf),
  combine: history,
  merge: (earlier, later) => [...earlier, ...later],
};

export const machineNameHistory = (asOf?: Date): MachineName[] =>
  readSilver(machineNamesTable, asOf);

/** Each machine under the name it had last, as of `asOf` when given. */
export function knownMachines(asOf?: Date): MachineName[] {
  const latest = new Map<string, MachineName>();

  for (const name of machineNameHistory(asOf)) latest.set(name.machineId, name);

  return [...latest.values()];
}

export class UnknownMachineError extends Error {}

/** The machine a name or short id points at, among the machines silver knows. */
export function machineNamed(name: string, machines: MachineName[]): string {
  const wanted = name.trim().toLowerCase();
  const found = machines.find(
    (m) => m.label.toLowerCase() === wanted || m.machineId.startsWith(wanted)
  );
  if (found) return found.machineId;
  const known = machines.map((m) => m.label).join(", ") || "none recorded yet";

  throw new UnknownMachineError(`no machine is named ${name} (known: ${known})`);
}

/** The name a machine had at `at`; before its first recorded name, that first name; never named, its short id. */
export function machineNameAt(
  names: MachineName[],
  machineId: string,
  at: string
): string {
  const ofMachine = names.filter((n) => n.machineId === machineId);
  const named = ofMachine.filter((n) => n.since <= at).at(-1) ?? ofMachine[0];

  return named?.label ?? shortId(machineId);
}
