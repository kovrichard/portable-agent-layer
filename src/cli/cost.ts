import { labelOfRuntime } from "../core/agent-registry";
import { injectedSessions } from "../silver/context-injections";
import { modelCallHours } from "../silver/model-calls";
import { palInferenceCalls } from "../silver/pal-inference";
import { turnCalls } from "../silver/turn-costs";
import { workDone } from "../silver/work-done";
import { leaf } from "../tools/lib/command";
import { efficiency } from "../tools/lib/cost/efficiency";
import { leaderboards } from "../tools/lib/cost/leaderboards";
import { modelMix, palSpend } from "../tools/lib/cost/mix";
import { contextOverhead } from "../tools/lib/cost/overhead";
import {
  efficiencyLines,
  leaderboardLines,
  overheadLines,
  shareLines,
} from "../tools/lib/cost/render";
import { costLines, costMonths } from "../tools/lib/cost-report";

function printCost(): undefined {
  const hours = modelCallHours();
  const lines = [
    ...costLines(costMonths(hours), labelOfRuntime),
    ...leaderboardLines(leaderboards(hours, turnCalls())),
    ...efficiencyLines(efficiency(hours, workDone())),
    ...shareLines("Model mix", modelMix(hours)),
    ...shareLines(
      "PAL's own spend per caller, already in the totals",
      palSpend(palInferenceCalls())
    ),
    ...overheadLines(contextOverhead(injectedSessions())),
  ];

  for (const line of lines) console.log(line);
}

export const costCommand = leaf({
  summary: "What each month was paid against its API-equivalent cost, per agent",
  run: () => printCost(),
});
