import { labelOfRuntime } from "../core/agent-registry";
import { injectedSessions } from "../silver/context-injections";
import { knownMachines, machineNameAt } from "../silver/machines";
import { modelCallHours } from "../silver/model-calls";
import { palInferenceCalls } from "../silver/pal-inference";
import { turnCalls } from "../silver/turn-costs";
import { workDone } from "../silver/work-done";
import { leaf } from "../tools/lib/command";
import { efficiency } from "../tools/lib/cost/efficiency";
import { leaderboards } from "../tools/lib/cost/leaderboards";
import { machineMix, modelMix, palSpend } from "../tools/lib/cost/mix";
import { contextOverhead } from "../tools/lib/cost/overhead";
import {
  efficiencyLines,
  leaderboardLines,
  overheadLines,
  shareLines,
} from "../tools/lib/cost/render";
import { costLines, costMonths } from "../tools/lib/cost-report";
import { MACHINE_OPTION, machineOption, onMachine } from "./machine-option";

/** Commits are collected on every machine from the same repos, so they belong to none of them. */
const EFFICIENCY_ON_ONE_MACHINE =
  "\n  Efficiency covers every machine: a commit belongs to its repo, not to the machine that read it.";

function printCost(machineName?: string): undefined {
  const machines = knownMachines();
  const machine = machineOption(machineName, machines);
  const allHours = modelCallHours();
  const hours = onMachine(allHours, machine);
  const nameOf = (id: string) => machineNameAt(machines, id, new Date().toISOString());
  const lines = [
    ...costLines(costMonths(hours), labelOfRuntime),
    ...leaderboardLines(leaderboards(hours, onMachine(turnCalls(), machine))),
    ...(machine
      ? [EFFICIENCY_ON_ONE_MACHINE]
      : efficiencyLines(efficiency(hours, workDone()))),
    ...shareLines("Model mix", modelMix(hours)),
    ...shareLines("Cost by machine", machineMix(allHours, nameOf)),
    ...shareLines(
      "PAL's own spend per caller, already in the totals",
      palSpend(onMachine(palInferenceCalls(), machine))
    ),
    ...overheadLines(contextOverhead(onMachine(injectedSessions(), machine))),
  ];

  for (const line of lines) console.log(line);
}

export const costCommand = leaf({
  summary: "What each month was paid against its API-equivalent cost, per agent",
  options: { machine: MACHINE_OPTION },
  run: ({ values }) => printCost(values.machine),
});
