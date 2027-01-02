import type { LoggedEvent } from "../../../bronze/events";
import { localDay } from "../../../core/wall-clock";
import {
  type HookHour,
  isHookHour,
  type FootprintRow as SilverRow,
} from "../../../silver/context-footprint";
import { injectedSessionsOf } from "../../../silver/context-injections";
import { contextOverhead } from "../cost/overhead";

export interface Listed {
  name: string;
  description: string;
}

export interface FootprintRow {
  source: string;
  charsPerSession: number;
  note: string;
}

/** A hook's older runs, which do not say how much of their output the model read. */
interface LeftOut {
  hook: string;
  runs: number;
}

export interface Footprint {
  rows: FootprintRow[];
  hookSessions: number;
  hookSince: string | null;
  leftOut: LeftOut[];
}

const round = (n: number) => Math.round(n * 10) / 10;

function sessionStartRows(silver: SilverRow[]): FootprintRow[] {
  const overhead = contextOverhead(injectedSessionsOf(silver as LoggedEvent[]));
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

function hookLabel(hour: HookHour): string {
  const part = typeof hour.part === "string" ? `:${hour.part}` : "";

  return `${hour.event ?? "unknown event"} hook ${hour.hook}${part}`;
}

const total = (hours: HookHour[], of: (hour: HookHour) => number) =>
  hours.reduce((sum, hour) => sum + of(hour), 0);

function hookRows(hours: HookHour[], sessions: number): FootprintRow[] {
  const byLabel = Map.groupBy(hours, hookLabel);

  return [...byLabel].flatMap(([source, group]) => {
    const chars = total(group, (h) => h.contextChars);
    const runs = total(group, (h) => h.runs);

    if (chars === 0) return [];

    return [
      {
        source,
        charsPerSession: chars / sessions,
        note: `${round(runs / sessions)} runs, ${Math.round(chars / runs)} chars each`,
      },
    ];
  });
}

function leftOutRuns(hours: HookHour[]): LeftOut[] {
  return [...Map.groupBy(hours, (hour) => String(hour.hook))]
    .map(([hook, group]) => ({ hook, runs: total(group, (h) => h.leftOut) }))
    .filter(({ runs }) => runs > 0)
    .sort((a, b) => b.runs - a.runs);
}

export function contextFootprint(silver: SilverRow[], listings: Listing[]): Footprint {
  const runs = silver.filter(isHookHour);
  const hookSessions = new Set(runs.map((run) => run.session ?? "none")).size;
  const [first] = [...runs].sort((a, b) => a.ts.localeCompare(b.ts));
  const rows = [
    ...sessionStartRows(silver),
    ...listings.flatMap(listingRow),
    ...hookRows(runs, hookSessions),
  ];

  return {
    rows: rows.sort((a, b) => b.charsPerSession - a.charsPerSession),
    hookSessions,
    hookSince: first === undefined ? null : localDay(new Date(first.ts)),
    leftOut: leftOutRuns(runs),
  };
}
