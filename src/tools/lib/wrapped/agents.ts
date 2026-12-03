import type { LoggedEvent } from "../../../bronze/events";
import type { ModelCallHour } from "../../../silver/model-calls";
import { type CostTotals, costMonths, costTotals } from "../cost-report";
import { ofType, type Tally, tally } from "./year";

export interface RuntimeCost {
  runtime: string;
  calls: number;
  cost: CostTotals;
}

export interface WrappedAgents {
  messages: Tally[];
  costs: RuntimeCost[];
}

function costOf(runtime: string, own: ModelCallHour[]): RuntimeCost {
  return {
    runtime,
    calls: own.reduce((sum, hour) => sum + hour.calls, 0),
    cost: costTotals(costMonths(own)),
  };
}

/** Shares are counted on the user's messages: sessions are minutes long on one agent and days long on another. */
export function wrappedAgents(
  events: LoggedEvent[],
  hours: ModelCallHour[]
): WrappedAgents {
  return {
    messages: tally(ofType(events, "turn"), (e) => e.runtime),
    costs: [...Map.groupBy(hours, (h) => h.runtime)]
      .map(([runtime, own]) => costOf(runtime, own))
      .sort((a, b) => b.calls - a.calls || a.runtime.localeCompare(b.runtime)),
  };
}
