import type { LoggedEvent } from "../../../bronze/events";
import { wrappedTotals } from "./totals";

export interface MachineYear {
  name: string;
  sessions: number;
  apiEquivalent: number;
}

/** Each machine with sessions or spend, busiest first; commits are left out, as they belong to repos. */
export function wrappedMachines(
  events: LoggedEvent[],
  nameOf: (machineId: string) => string
): MachineYear[] {
  const byMachine = Map.groupBy(
    events.filter((e) => typeof e.machine === "string" && e.type !== "commit"),
    (e) => e.machine
  );

  return [...byMachine]
    .map(([machine, own]) => {
      const totals = wrappedTotals(own);

      return {
        name: nameOf(machine),
        sessions: totals.sessions,
        apiEquivalent: totals.cost.apiEquivalent,
      };
    })
    .filter((m) => m.sessions > 0 || m.apiEquivalent > 0)
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
}

/** The year on one machine; commits stay, since every machine reads the same repos. */
export const onlyMachine = (events: LoggedEvent[], machine: string): LoggedEvent[] =>
  events.filter((e) => e.type === "commit" || e.machine === machine);
