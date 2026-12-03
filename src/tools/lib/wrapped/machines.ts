import { wrappedTotals } from "./totals";
import type { WrappedYear } from "./year";

export interface MachineYear {
  name: string;
  sessions: number;
  apiEquivalent: number;
}

/** Each machine with sessions or spend, busiest first; commits are left out, as they belong to repos. */
export function wrappedMachines(
  { events, hours }: Pick<WrappedYear, "events" | "hours">,
  nameOf: (machineId: string) => string
): MachineYear[] {
  const ofMachines = events.filter(
    (e) => typeof e.machine === "string" && e.type !== "commit"
  );
  const machines = new Set([
    ...ofMachines.map((e) => e.machine),
    ...hours.map((h) => h.machine),
  ]);

  return [...machines]
    .map((machine) => {
      const totals = wrappedTotals(
        ofMachines.filter((e) => e.machine === machine),
        hours.filter((h) => h.machine === machine)
      );

      return {
        name: nameOf(machine),
        sessions: totals.sessions,
        apiEquivalent: totals.cost.apiEquivalent,
      };
    })
    .filter((m) => m.sessions > 0 || m.apiEquivalent > 0)
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
}
