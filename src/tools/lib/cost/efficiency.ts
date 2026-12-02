import { localDay } from "../../../core/wall-clock";
import type { ModelCallHour } from "../../../silver/model-calls";
import type { WorkDone } from "../../../silver/work-done";
import { costOfHour, hourStart } from "../silver-usage";

export interface PerUnit {
  cost: number;
  units: number;
  lowerBound: boolean;
}

export interface Efficiency {
  since: string;
  perCommit: PerUnit | null;
  perClosedIsc: PerUnit | null;
  cacheHitRate: number | null;
}

function cacheHitRate(hours: ModelCallHour[]): number | null {
  let read = 0;
  let prompt = 0;

  for (const { tokens } of hours) {
    prompt += tokens.input + tokens.cacheRead + tokens.cacheWrite5m + tokens.cacheWrite1h;
    read += tokens.cacheRead;
  }

  return prompt === 0 ? null : read / prompt;
}

function perUnit(spent: number, unpriced: number, units: number): PerUnit | null {
  return units === 0 ? null : { cost: spent / units, units, lowerBound: unpriced > 0 };
}

/** Only since the hour of the first logged model call: older work cost nothing PAL saw. */
export function efficiency(hours: ModelCallHour[], work: WorkDone[]): Efficiency | null {
  const [first] = hours.map((h) => h.hour).sort();
  if (first === undefined) return null;
  const since = hourStart(first);
  const prices = hours.map((hour) => ({ price: costOfHour(hour), calls: hour.calls }));
  const spent = prices.reduce((sum, p) => sum + (p.price ?? 0), 0);
  const unpriced = prices.reduce((n, p) => n + (p.price === null ? p.calls : 0), 0);
  const counted = (kind: WorkDone["kind"]) =>
    work.filter((w) => w.kind === kind && w.ts >= since).length;

  return {
    since: localDay(new Date(since)),
    perCommit: perUnit(spent, unpriced, counted("commit")),
    perClosedIsc: perUnit(spent, unpriced, counted("kept")),
    cacheHitRate: cacheHitRate(hours),
  };
}
