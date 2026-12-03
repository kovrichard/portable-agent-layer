import type { LoggedEvent } from "../../../bronze/events";
import type { ModelCallHour } from "../../../silver/model-calls";
import { costOfHour } from "../silver-usage";
import { numberOf, ofType } from "../wrapped/year";

export interface Share {
  label: string;
  calls: number;
  cost: number;
  unpriced: number;
}

function shares<T>(
  rows: T[],
  labelOf: (row: T) => string,
  priceOf: (row: T) => number | null,
  callsOf: (row: T) => number
): Share[] {
  const byLabel = new Map<string, Share>();

  for (const row of rows) {
    const label = labelOf(row);
    const share = byLabel.get(label) ?? { label, calls: 0, cost: 0, unpriced: 0 };
    byLabel.set(label, share);
    share.calls += callsOf(row);
    const price = priceOf(row);
    if (price === null) share.unpriced += callsOf(row);
    else share.cost += price;
  }

  return [...byLabel.values()].sort(
    (a, b) => b.cost - a.cost || b.calls - a.calls || a.label.localeCompare(b.label)
  );
}

const textOr = (value: unknown, fallback: string) =>
  typeof value === "string" ? value : fallback;

export function modelMix(hours: ModelCallHour[]): Share[] {
  return shares(
    hours,
    (hour) => (hour.model === "unknown" ? "unknown model" : hour.model),
    costOfHour,
    (hour) => hour.calls
  );
}

export function machineMix(
  hours: ModelCallHour[],
  nameOf: (machineId: string) => string
): Share[] {
  return shares(
    hours,
    (hour) => nameOf(hour.machine),
    costOfHour,
    (hour) => hour.calls
  );
}

/** Already inside the model calls PAL spawned; never add it to a total. */
export function palSpend(events: LoggedEvent[]): Share[] {
  return shares(
    ofType(events, "inference_call"),
    (call) => textOr(call.caller, "unknown caller"),
    (call) => numberOf(call.costUsd),
    () => 1
  );
}
