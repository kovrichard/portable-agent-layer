import { readRegistryEntries } from "../core/identity-store";
import { loadMachine, machinesDir } from "../core/machine";
import { appendEvent } from "./events";

export const MAX_MACHINE_LABEL = 64;

export interface NamedMachine {
  id: string;
  label: string;
  os: string;
  since: string;
}

/** Two machines backfilling the same synced registry entry log one event between them. */
const backfilledEventId = (machine: NamedMachine) =>
  `machine-named:${machine.id}:${machine.label}:${machine.since}`;

export function logMachineNamed(machine: NamedMachine, id?: string): string | null {
  return appendEvent(
    "machine_named",
    { machineId: machine.id, label: machine.label, os: machine.os },
    { ts: machine.since, id }
  );
}

export const backfillMachineName = (machine: NamedMachine) =>
  logMachineNamed(machine, backfilledEventId(machine));

/** This machine and every machine whose registry entry synced here, each under its current name. */
export function namedMachines(): NamedMachine[] {
  const self = loadMachine();
  const registry = readRegistryEntries(machinesDir()).map(
    (entry): NamedMachine => ({
      id: entry.id,
      label: entry.label,
      os: String(entry.os ?? ""),
      since: String(entry.updated ?? self.createdAt),
    })
  );
  const others = registry.filter((entry) => entry.id !== self.id);
  const selfEntry = registry.find((entry) => entry.id === self.id);
  const selfSince = selfEntry?.label === self.label ? selfEntry.since : self.createdAt;

  return [{ id: self.id, label: self.label, os: self.os, since: selfSince }, ...others];
}
