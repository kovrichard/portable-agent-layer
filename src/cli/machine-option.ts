import {
  knownMachines,
  type MachineName,
  machineNamed,
  UnknownMachineError,
} from "../silver/machines";
import { UsageError } from "../tools/lib/command";

export const MACHINE_OPTION = {
  type: "string",
  value: "<name>",
  description: "Only what this synced machine did (see pal cli machine list)",
} as const;

/** The machine id `--machine` names, or undefined when it was not given; a name silver does not know is a usage error. */
export function machineOption(
  name: string | undefined,
  machines: MachineName[] = knownMachines()
): string | undefined {
  if (name === undefined) return undefined;

  try {
    return machineNamed(name, machines);
  } catch (err) {
    if (err instanceof UnknownMachineError) throw new UsageError(err.message);
    throw err;
  }
}

/** Only the rows of `machine`, or every row when no machine was asked for. */
export const onMachine = <T extends { machine?: unknown }>(
  rows: T[],
  machine: string | undefined
): T[] => (machine ? rows.filter((row) => row.machine === machine) : rows);
