/**
 * Silver: every table PAL reads and displays, built from bronze and owning
 * nothing bronze lacks. Each table is kept as one small file per bronze month,
 * rebuilt only when that month's file changed, or extended by just the appended
 * lines when the table can merge. Deleting records/silver loses nothing: the
 * next read rebuilds it.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import type { EventType } from "../bronze/event-fields";
import {
  type BronzeMonth,
  bronzeMonths,
  eventsOfMonth,
  type LoggedEvent,
} from "../bronze/events";
import { eventsOfMonthFrom, monthFingerprint } from "../bronze/month-tail";
import { palHome } from "../core/paths";

export type SilverWindow = "all" | { days: number };

export interface SilverTable<Part, Table> {
  name: string;
  summary: string;
  /** Raised whenever fromMonth changes, so every stored month is built again. */
  version: number;
  window: SilverWindow;
  types: readonly EventType[];
  fromMonth(events: LoggedEvent[]): Part;
  combine(parts: Part[]): Table;
  /**
   * Set only when merge(fromMonth(a), fromMonth(b)) equals fromMonth(a ++ b):
   * a read then parses just the lines appended to a month since the last one.
   */
  merge?(earlier: Part, later: Part): Part;
}

interface StoredMonth<Part> {
  version: number;
  size: number;
  mtimeMs: number;
  read?: number;
  tail?: string;
  part: Part;
}

type Built<Part> = Pick<StoredMonth<Part>, "part" | "read" | "tail">;

const DAY_MS = 86_400_000;

export const silverDir = () => resolve(palHome(), "records", "silver");

const tableDir = (name: string) => resolve(silverDir(), name);

const monthFile = (name: string, month: string) =>
  resolve(tableDir(name), `${month}.json`);

function firstMonthOf(window: SilverWindow, asOf: Date): string {
  if (window === "all") return "";

  return new Date(asOf.getTime() - window.days * DAY_MS).toISOString().slice(0, 7);
}

function storedMonth<Part>(name: string, month: string): StoredMonth<Part> | null {
  try {
    return JSON.parse(readFileSync(monthFile(name, month), "utf-8"));
  } catch {
    return null;
  }
}

function ofTypes(table: SilverTable<unknown, unknown>, events: LoggedEvent[]) {
  return events.filter((e) => table.types.includes(e.type as EventType));
}

/** Only what was appended since the stored read; the whole month when anything before it changed. */
function appendedMonth<Part>(
  table: SilverTable<Part, unknown>,
  merge: (earlier: Part, later: Part) => Part,
  bronze: BronzeMonth,
  stored: StoredMonth<Part> | null
): Built<Part> {
  const grewOnly =
    stored?.read !== undefined && monthFingerprint(bronze, stored.read) === stored.tail;
  const from = grewOnly ? (stored?.read ?? 0) : 0;
  const { events, end } = eventsOfMonthFrom(bronze, from);
  const added = table.fromMonth(ofTypes(table, events));

  return {
    part: grewOnly && stored ? merge(stored.part, added) : added,
    read: end,
    tail: monthFingerprint(bronze, end),
  };
}

function builtMonth<Part>(table: SilverTable<Part, unknown>, bronze: BronzeMonth): Part {
  const { size, mtimeMs } = statSync(bronze.file);
  const found = storedMonth<Part>(table.name, bronze.month);
  const stored = found?.version === table.version ? found : null;
  if (stored?.size === size && stored.mtimeMs === mtimeMs) return stored.part;
  const built: Built<Part> = table.merge
    ? appendedMonth(table, table.merge, bronze, stored)
    : { part: table.fromMonth(ofTypes(table, eventsOfMonth(bronze))) };
  mkdirSync(tableDir(table.name), { recursive: true });
  writeFileSync(
    monthFile(table.name, bronze.month),
    JSON.stringify({ version: table.version, size, mtimeMs, ...built })
  );

  return built.part;
}

/** A past month's part as it stood at `asOf`, never stored: only the present is kept. */
function monthAsOf<Part>(
  table: SilverTable<Part, unknown>,
  bronze: BronzeMonth,
  asOf: string
): Part {
  return table.fromMonth(
    ofTypes(table, eventsOfMonth(bronze)).filter((e) => e.ts <= asOf)
  );
}

function monthsRead(
  table: SilverTable<unknown, unknown>,
  at: Date,
  since?: Date
): BronzeMonth[] {
  const windowStart = firstMonthOf(table.window, at);
  const sinceMonth = since?.toISOString().slice(0, 7) ?? "";
  const from = windowStart > sinceMonth ? windowStart : sinceMonth;

  return bronzeMonths().filter((m) => m.month >= from);
}

export interface MonthCheck {
  month: string;
  matches: boolean;
}

/**
 * Each month a read of the table returns, compared with that month built again
 * from all of its bronze: a mismatch is a merge that broke its contract, or a
 * fromMonth change shipped without a version bump.
 */
export function verifySilver<Part>(table: SilverTable<Part, unknown>): MonthCheck[] {
  return monthsRead(table, new Date()).map((bronze) => ({
    month: bronze.month,
    matches: Bun.deepEquals(
      builtMonth(table, bronze),
      table.fromMonth(ofTypes(table, eventsOfMonth(bronze)))
    ),
  }));
}

/**
 * The table as it stands now, or as bronze held it at `asOf` for time travel.
 * Only months inside the table's window are read, and none before `since`'s month.
 */
export function readSilver<Part, Table>(
  table: SilverTable<Part, Table>,
  asOf?: Date,
  since?: Date
): Table {
  const at = asOf ?? new Date();
  const atMonth = at.toISOString().slice(0, 7);
  const months = monthsRead(table, at, since).filter((m) => !asOf || m.month <= atMonth);

  return table.combine(
    months.map((m) =>
      asOf && m.month === atMonth
        ? monthAsOf(table, m, at.toISOString())
        : builtMonth(table, m)
    )
  );
}

/** Drop what a table keeps, so the next read builds it from bronze alone. */
export function forgetSilver(name: string): void {
  if (existsSync(tableDir(name))) rmSync(tableDir(name), { recursive: true });
}
