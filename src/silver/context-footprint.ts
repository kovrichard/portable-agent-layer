import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { charsRead, modelCharsOfPrinted } from "../core/hook-model-text";
import { eventsFrom } from "./events-of-type";
import { slim } from "./rows";
import type { SilverTable } from "./silver";

/** One hour of one hook's runs in a session: how many ran and what the model read of their output. */
export interface HookHour {
  id: string;
  ts: string;
  type: "hook_run";
  machine: string;
  session: string | null;
  hook: unknown;
  event: unknown;
  part: unknown;
  runs: number;
  contextChars: number;
  /** Older runs whose output may have steered the agent's program; counted in neither number above. */
  leftOut: number;
}

export type FootprintRow = LoggedEvent | HookHour;

export const isHookHour = (row: FootprintRow): row is HookHour => "runs" in row;

const INJECTED = new Set([
  "id",
  "ts",
  "type",
  "session",
  "machine",
  ...EVENT_FIELDS.context_injected,
]);

/** The session-start reminder is counted from context_injected instead. */
const printed = (e: LoggedEvent) =>
  e.hook !== "LoadContext" && typeof e.outputChars === "number";

function contextCharsOf(run: LoggedEvent): number | null {
  if (typeof run.contextChars === "number") return run.contextChars;
  const event = typeof run.event === "string" ? run.event : null;

  return modelCharsOfPrinted(run.runtime, event, Number(run.outputChars));
}

function hourOf(run: LoggedEvent): HookHour {
  const ts = `${run.ts.slice(0, 13)}:00:00.000Z`;
  const { machine, session, hook, event, part } = run;
  const contextChars = contextCharsOf(run);

  return {
    id: JSON.stringify([machine, session, hook, event, part, ts]),
    ts,
    type: "hook_run",
    machine,
    session,
    hook,
    event,
    part,
    runs: contextChars === null ? 0 : 1,
    contextChars: contextChars ?? 0,
    leftOut: contextChars === null ? 1 : 0,
  };
}

/** The reminder is hook output too, so the model may have read only its preview. */
const startOf = (e: LoggedEvent): LoggedEvent =>
  typeof e.dynamicChars === "number"
    ? { ...slim(e, INJECTED), dynamicChars: charsRead(e.runtime, e.dynamicChars) }
    : slim(e, INJECTED);

/** Two rows of one hook hour add up; an event read twice is kept once. */
const added = (seen: FootprintRow, row: FootprintRow): FootprintRow =>
  isHookHour(seen) && isHookHour(row)
    ? {
        ...seen,
        runs: seen.runs + row.runs,
        contextChars: seen.contextChars + row.contextChars,
        leftOut: seen.leftOut + row.leftOut,
      }
    : seen;

function summed(rows: FootprintRow[]): FootprintRow[] {
  const byId = new Map<string, FootprintRow>();

  for (const row of rows) {
    const seen = byId.get(row.id);
    byId.set(row.id, seen ? added(seen, row) : row);
  }

  return [...byId.values()];
}

function footprintRows(events: LoggedEvent[]): FootprintRow[] {
  return summed(
    events.flatMap((e): FootprintRow[] => {
      if (e.type === "context_injected") return [startOf(e)];

      return printed(e) ? [hourOf(e)] : [];
    })
  );
}

export const contextFootprintTable: SilverTable<FootprintRow[], FootprintRow[]> = {
  name: "context-footprint",
  summary:
    "What each session start injected, and each hook's runs and the characters of them the model read, per session and hour",
  version: 4,
  window: "all",
  types: ["context_injected", "hook_run"],
  fromMonth: footprintRows,
  combine: (parts) => parts.flat(),
  merge: (earlier, later) => summed([...earlier, ...later]),
};

/** Session starts at or after `since`, and hook hours that began at or after it. */
export const contextFootprintSince = (since: Date): FootprintRow[] =>
  eventsFrom(contextFootprintTable as SilverTable<LoggedEvent[], LoggedEvent[]>, since);
