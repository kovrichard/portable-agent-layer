import type { LoggedEvent } from "../bronze/events";
import { hoursOf, type PricedCalls, uniqueCalls } from "./model-calls";
import { readSilver, type SilverTable } from "./silver";

/** One user message, every model call its session made until the next one, and how many tools it ran. */
export interface TurnCalls {
  id: string;
  ts: string;
  project: string | null;
  machine: string;
  calls: PricedCalls[];
  tools: number;
}

/** What a session did this month before its first turn here: it belongs to its last turn before. */
interface Leading {
  calls: PricedCalls[];
  tools: number;
}

interface MonthTurns {
  turns: (TurnCalls & { session: string })[];
  leading: Record<string, Leading>;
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

const toolsIn = (events: LoggedEvent[]) =>
  events.filter((e) => e.type === "tool_call").length;

const spanOf = (inside: LoggedEvent[]): Leading => ({
  calls: priced(inside.filter((e) => e.type === "model_call")),
  tools: toolsIn(inside),
});

/** No turn runs for a day, so only an event on a month's first day can finish the month before's last turn. */
const mayFinishLastMonthsTurn = (event: LoggedEvent) => event.ts.slice(8, 10) === "01";

function turnsOfMonth(events: LoggedEvent[]): MonthTurns {
  const calls = new Set(uniqueCalls(events.filter((e) => e.type === "model_call")));
  const inTimeOrder = events
    .filter((e) => e.type !== "model_call" || calls.has(e))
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
      ...spanOf(inside),
    })),
    leading: Object.fromEntries([...leading].map(([s, own]) => [s, spanOf(own)])),
  };
}

function joinMonths(parts: MonthTurns[]): TurnCalls[] {
  const turns: TurnCalls[] = [];
  const lastOf = new Map<string, TurnCalls>();

  for (const part of parts) {
    for (const [session, { calls, tools }] of Object.entries(part.leading)) {
      const last = lastOf.get(session);
      if (!last) continue;
      last.calls.push(...calls);
      last.tools += tools;
    }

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
  summary:
    "Every user message with the model calls its session made and the tools it ran until the next one",
  version: 3,
  window: "all",
  types: ["turn", "model_call", "tool_call"],
  fromMonth: turnsOfMonth,
  combine: joinMonths,
};

export const turnCalls = (asOf?: Date): TurnCalls[] => readSilver(turnCostsTable, asOf);
