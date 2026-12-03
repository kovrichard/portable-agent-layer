import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom } from "./events-of-type";
import { slim } from "./rows";
import type { SilverTable } from "./silver";

/** One hour of one hook's runs in a session: how many ran and what they printed. */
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
  outputChars: number;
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

function hourOf(run: LoggedEvent): HookHour {
  const ts = `${run.ts.slice(0, 13)}:00:00.000Z`;
  const { machine, session, hook, event, part } = run;

  return {
    id: JSON.stringify([machine, session, hook, event, part, ts]),
    ts,
    type: "hook_run",
    machine,
    session,
    hook,
    event,
    part,
    runs: 1,
    outputChars: Number(run.outputChars),
  };
}

/** Two rows of one hook hour add up; an event read twice is kept once. */
const added = (seen: FootprintRow, row: FootprintRow): FootprintRow =>
  isHookHour(seen) && isHookHour(row)
    ? {
        ...seen,
        runs: seen.runs + row.runs,
        outputChars: seen.outputChars + row.outputChars,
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
      if (e.type === "context_injected") return [slim(e, INJECTED)];

      return printed(e) ? [hourOf(e)] : [];
    })
  );
}

export const contextFootprintTable: SilverTable<FootprintRow[], FootprintRow[]> = {
  name: "context-footprint",
  summary:
    "What each session start injected, and each hook's runs and printed characters per session and hour",
  version: 3,
  window: "all",
  types: ["context_injected", "hook_run"],
  fromMonth: footprintRows,
  combine: (parts) => parts.flat(),
  merge: (earlier, later) => summed([...earlier, ...later]),
};

/** Session starts at or after `since`, and hook hours that began at or after it. */
export const contextFootprintSince = (since: Date): FootprintRow[] =>
  eventsFrom(contextFootprintTable as SilverTable<LoggedEvent[], LoggedEvent[]>, since);
