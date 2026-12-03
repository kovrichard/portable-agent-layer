import type { LoggedEvent } from "../bronze/events";
import { hoursOf, type PricedCalls, uniqueCalls } from "./model-calls";
import { readSilver, type SilverTable } from "./silver";

/** One user message and every model call its session made until the next one. */
export interface TurnCalls {
  id: string;
  ts: string;
  project: string | null;
  machine: string;
  calls: PricedCalls[];
}

interface MonthTurns {
  turns: (TurnCalls & { session: string })[];
  /** Calls a session made this month before its first turn here: they belong to its last turn before. */
  leading: Record<string, PricedCalls[]>;
}

const priced = (calls: LoggedEvent[]): PricedCalls[] =>
  hoursOf(calls).map(({ hour, runtime, model, tokens, calls, recordedCost }) => ({
    hour,
    runtime,
    model,
    tokens,
    calls,
    recordedCost,
  }));

/** No turn runs for a day, so only a call on a month's first day can finish the month before's last turn. */
const mayFinishLastMonthsTurn = (call: LoggedEvent) => call.ts.slice(8, 10) === "01";

function turnsOfMonth(events: LoggedEvent[]): MonthTurns {
  const calls = new Set(uniqueCalls(events.filter((e) => e.type === "model_call")));
  const inTimeOrder = events
    .filter((e) => e.type === "turn" || calls.has(e))
    .sort((a, b) => a.ts.localeCompare(b.ts));
  const turns: { turn: LoggedEvent; session: string; inside: LoggedEvent[] }[] = [];
  const open = new Map<string, LoggedEvent[]>();
  const leading = new Map<string, LoggedEvent[]>();

  for (const e of inTimeOrder) {
    if (e.session === null) continue;
    const inside = open.get(e.session);

    if (e.type === "turn") {
      const own: LoggedEvent[] = [];
      turns.push({ turn: e, session: e.session, inside: own });
      open.set(e.session, own);
    } else if (inside) inside.push(e);
    else if (mayFinishLastMonthsTurn(e))
      leading.set(e.session, [...(leading.get(e.session) ?? []), e]);
  }

  return {
    turns: turns.map(({ turn, session, inside }) => ({
      id: turn.id,
      ts: turn.ts,
      project: turn.project,
      machine: turn.machine,
      session,
      calls: priced(inside),
    })),
    leading: Object.fromEntries([...leading].map(([s, own]) => [s, priced(own)])),
  };
}

function joinMonths(parts: MonthTurns[]): TurnCalls[] {
  const turns: TurnCalls[] = [];
  const lastOf = new Map<string, TurnCalls>();

  for (const part of parts) {
    for (const [session, calls] of Object.entries(part.leading))
      lastOf.get(session)?.calls.push(...calls);

    for (const { session, ...turn } of part.turns) {
      const own = { ...turn, calls: [...turn.calls] };
      turns.push(own);
      lastOf.set(session, own);
    }
  }

  return turns;
}

export const turnCostsTable: SilverTable<MonthTurns, TurnCalls[]> = {
  name: "turn-costs",
  summary: "Every user message with the model calls its session made until the next one",
  version: 2,
  window: "all",
  types: ["turn", "model_call"],
  fromMonth: turnsOfMonth,
  combine: joinMonths,
};

export const turnCalls = (asOf?: Date): TurnCalls[] => readSilver(turnCostsTable, asOf);
