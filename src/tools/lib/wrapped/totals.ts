import type { LoggedEvent } from "../../../bronze/events";
import type { ModelCallHour } from "../../../silver/model-calls";
import { type CostTotals, costMonths, costTotals } from "../cost-report";
import { ofType } from "./year";

export interface WrappedTotals {
  projects: number;
  sessions: number;
  commits: number;
  tokens: number;
  callsWithoutTokens: number;
  cost: CostTotals;
}

function distinct(values: (string | null)[]): number {
  return new Set(values.filter((v) => v !== null)).size;
}

const isSpawnedCall = (e: LoggedEvent) =>
  e.type === "model_call" && e.entrypoint === "sdk-cli";

const showsTheUser = (e: LoggedEvent) =>
  e.type === "turn" || (e.type === "model_call" && !isSpawnedCall(e));

/** PAL's own background inference runs as SDK sessions nobody typed into. */
function sessionsOfTheUser(events: LoggedEvent[]): number {
  const spawned = new Set(events.filter(isSpawnedCall).map((e) => e.session));

  for (const e of events.filter(showsTheUser)) spawned.delete(e.session);

  return distinct(events.map((e) => e.session).filter((s) => !spawned.has(s)));
}

const tokensOf = ({ tokens }: ModelCallHour) =>
  tokens.input +
  tokens.output +
  tokens.cacheWrite5m +
  tokens.cacheWrite1h +
  tokens.cacheRead;

const sum = (hours: ModelCallHour[], of: (hour: ModelCallHour) => number) =>
  hours.reduce((total, hour) => total + of(hour), 0);

export function wrappedTotals(
  events: LoggedEvent[],
  hours: ModelCallHour[]
): WrappedTotals {
  return {
    projects: distinct(events.map((e) => e.project)),
    sessions: sessionsOfTheUser(events),
    commits: ofType(events, "commit").length,
    tokens: sum(hours, tokensOf),
    callsWithoutTokens: sum(hours, (h) => h.untokenized),
    cost: costTotals(costMonths(hours)),
  };
}
