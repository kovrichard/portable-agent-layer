import {
  backfillMachineName,
  type NamedMachine,
  namedMachines,
} from "../../../bronze/machine-names";
import { knownMachines } from "../../../silver/machines";

const nameKey = (machineId: string, label: string) => `${machineId}:${label}`;

/** This machine and every synced one whose current name no machine_named event records yet. */
export function unrecordedMachineNames(): NamedMachine[] {
  const recorded = new Set(knownMachines().map((n) => nameKey(n.machineId, n.label)));

  return namedMachines().filter((m) => !recorded.has(nameKey(m.id, m.label)));
}

export function collectMachineNames(): number {
  const unrecorded = unrecordedMachineNames();

  for (const machine of unrecorded) backfillMachineName(machine);

  return unrecorded.length;
}
