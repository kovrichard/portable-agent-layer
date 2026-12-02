import type { LoggedEvent } from "../../../bronze/events";
import { injectedSessionsOf } from "../../../silver/context-injections";
import { contextOverhead } from "../cost/overhead";
import { dayOf, numberOf, ofType } from "../wrapped/year";

export interface Listed {
  name: string;
  description: string;
}

export interface FootprintRow {
  source: string;
  charsPerSession: number;
  note: string;
}

export interface Footprint {
  rows: FootprintRow[];
  hookSessions: number;
  hookSince: string | null;
}

const round = (n: number) => Math.round(n * 10) / 10;

function sessionStartRows(events: LoggedEvent[]): FootprintRow[] {
  const overhead = contextOverhead(injectedSessionsOf(events));
  if (overhead === null) return [];
  const note = `once per session, ${overhead.sessions} sessions`;
  const { instructionsChars, semiStaticChars, dynamicChars } = overhead.perSession;

  return [
    {
      source: "Instructions file (CLAUDE.md / AGENTS.md)",
      charsPerSession: instructionsChars,
      note,
    },
    {
      source: "Semi-static imports (opinions, steering)",
      charsPerSession: semiStaticChars,
      note,
    },
    {
      source: "Session-start reminder (progress, projects)",
      charsPerSession: dynamicChars,
      note,
    },
  ];
}

function listingChars(listed: Listed[]): number {
  return listed.reduce(
    (sum, item) => sum + item.name.length + item.description.length + 4,
    0
  );
}

export interface Listing {
  source: string;
  listed: Listed[];
  noun: string;
}

function listingRow({ source, listed, noun }: Listing): FootprintRow[] {
  if (listed.length === 0) return [];

  return [
    {
      source,
      charsPerSession: listingChars(listed),
      note: `${listed.length} ${noun}, sized today`,
    },
  ];
}

function hookRunsBesidesSessionStartReminder(events: LoggedEvent[]): LoggedEvent[] {
  return ofType(events, "hook_run").filter(
    (e) => e.hook !== "LoadContext" && numberOf(e.outputChars) !== null
  );
}

function hookLabel(run: LoggedEvent): string {
  const part = typeof run.part === "string" ? `:${run.part}` : "";

  return `${run.event ?? "unknown event"} hook ${run.hook}${part}`;
}

function hookRows(runs: LoggedEvent[], sessions: number): FootprintRow[] {
  const byLabel = Map.groupBy(runs, hookLabel);

  return [...byLabel].flatMap(([source, group]) => {
    const chars = group.reduce((sum, run) => sum + (numberOf(run.outputChars) ?? 0), 0);
    if (chars === 0) return [];

    return [
      {
        source,
        charsPerSession: chars / sessions,
        note: `${round(group.length / sessions)} runs, ${Math.round(chars / group.length)} chars each`,
      },
    ];
  });
}

export function contextFootprint(events: LoggedEvent[], listings: Listing[]): Footprint {
  const runs = hookRunsBesidesSessionStartReminder(events);
  const hookSessions = new Set(runs.map((run) => run.session ?? "none")).size;
  const [first] = [...runs].sort((a, b) => a.ts.localeCompare(b.ts));
  const rows = [
    ...sessionStartRows(events),
    ...listings.flatMap(listingRow),
    ...hookRows(runs, hookSessions),
  ];

  return {
    rows: rows.sort((a, b) => b.charsPerSession - a.charsPerSession),
    hookSessions,
    hookSince: first === undefined ? null : dayOf(first),
  };
}
