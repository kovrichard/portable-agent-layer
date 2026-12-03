import type { LoggedEvent } from "../bronze/events";
import { claudeCallKey } from "../bronze/model-call-key";
import { readSilver, type SilverTable } from "./silver";

interface CallTokens {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
}

/** Every model call of one hour that shares a machine, agent, model, folder, project, session and billing. */
export interface ModelCallHour {
  hour: string;
  machine: string;
  runtime: string;
  model: string;
  project: string | null;
  cwd: string;
  session: string | null;
  billing: string;
  plan: string | null;
  extraUsage: boolean;
  /** How the agent was started: `sdk-cli` is PAL's own background inference. */
  entrypoint: string | null;
  tokens: CallTokens;
  calls: number;
  /** Calls that reported no token count at all. */
  untokenized: number;
  recordedCost: number | null;
}

/** What pricing a group of calls reads. */
export type PricedCalls = Pick<
  ModelCallHour,
  "hour" | "runtime" | "model" | "tokens" | "calls" | "recordedCost"
>;

const countOf = (value: unknown) => (typeof value === "number" ? value : 0);
const textOf = (value: unknown, fallback: string) =>
  typeof value === "string" ? value : fallback;
const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);

function tokensOf(event: LoggedEvent): CallTokens {
  return {
    input: countOf(event.inputTokens),
    output: countOf(event.outputTokens),
    cacheWrite5m: countOf(event.cacheWrite5m),
    cacheWrite1h: countOf(event.cacheWrite1h),
    cacheRead: countOf(event.cacheRead),
  };
}

/** A Claude call copied into a forked session is the same call; every other agent's event id names its source. */
const uniqueKeyOf = (event: LoggedEvent) =>
  event.runtime === "claude" ? `claude|${claudeCallKey(event)}` : event.id;

export function uniqueCalls(events: LoggedEvent[]): LoggedEvent[] {
  const byKey = new Map<string, LoggedEvent>();

  for (const event of events) {
    const key = uniqueKeyOf(event);
    if (!byKey.has(key)) byKey.set(key, event);
  }

  return [...byKey.values()];
}

const TOKEN_FIELDS = [
  "inputTokens",
  "outputTokens",
  "cacheWrite5m",
  "cacheWrite1h",
  "cacheRead",
] as const;

const reportsTokens = (event: LoggedEvent) =>
  TOKEN_FIELDS.some((field) => typeof event[field] === "number");

function hourOf(
  event: LoggedEvent
): Omit<ModelCallHour, "tokens" | "calls" | "untokenized" | "recordedCost"> {
  return {
    hour: event.ts.slice(0, 13),
    machine: textOf(event.machine, ""),
    runtime: textOf(event.runtime, "unknown"),
    model: textOf(event.model, "unknown"),
    project: textOrNull(event.project),
    cwd: textOf(event.cwd, ""),
    session: textOrNull(event.session),
    billing: textOf(event.billing, "unknown"),
    plan: textOrNull(event.plan),
    extraUsage: event.extraUsage === true,
    entrypoint: textOrNull(event.entrypoint),
  };
}

function addTokens(into: CallTokens, from: CallTokens): void {
  into.input += from.input;
  into.output += from.output;
  into.cacheWrite5m += from.cacheWrite5m;
  into.cacheWrite1h += from.cacheWrite1h;
  into.cacheRead += from.cacheRead;
}

const recordedCostOf = (event: LoggedEvent) =>
  typeof event.costUsd === "number" ? event.costUsd : null;

function addCall(hours: Map<string, ModelCallHour>, event: LoggedEvent): void {
  const head = hourOf(event);
  const cost = recordedCostOf(event);
  const key = JSON.stringify([head, cost === null]);
  const hour = hours.get(key) ?? {
    ...head,
    tokens: { input: 0, output: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0 },
    calls: 0,
    untokenized: 0,
    recordedCost: cost === null ? null : 0,
  };
  addTokens(hour.tokens, tokensOf(event));
  hour.calls += 1;

  if (!reportsTokens(event)) hour.untokenized += 1;

  if (hour.recordedCost !== null) hour.recordedCost += cost ?? 0;
  hours.set(key, hour);
}

export function hoursOf(events: LoggedEvent[]): ModelCallHour[] {
  const hours = new Map<string, ModelCallHour>();

  for (const event of uniqueCalls(events)) addCall(hours, event);

  return [...hours.values()];
}

export const modelCallsTable: SilverTable<ModelCallHour[], ModelCallHour[]> = {
  name: "model-calls",
  summary:
    "Every agent's model calls per hour, machine, model, folder, session and billing, duplicates removed",
  version: 3,
  window: "all",
  types: ["model_call"],
  fromMonth: hoursOf,
  combine: (parts) => parts.flat(),
};

export const modelCallHours = (asOf?: Date): ModelCallHour[] =>
  readSilver(modelCallsTable, asOf);
