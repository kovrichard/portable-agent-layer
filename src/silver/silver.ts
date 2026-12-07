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
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import type { EventType } from "../bronze/event-fields";
import {
  type BronzeMonth,
  bronzeMonths,
  eventTextMonths,
  type LoggedEvent,
} from "../bronze/events";
import { monthFingerprint, scanMonth } from "../bronze/month-tail";
import { palHome } from "../core/paths";

export type SilverWindow = "all" | { days: number };

export interface SilverTable<Part, Table, Event extends { type: string } = LoggedEvent> {
  name: string;
  summary: string;
  /** Raised whenever fromMonth changes, so every stored month is built again. */
  version: number;
  window: SilverWindow;
  /** Built from the event text months instead of the event log months. */
  source?: "event-text";
  types: readonly Event["type"][];
  fromMonth(events: Event[]): Part;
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

type AnyTable = SilverTable<unknown, unknown>;

/**
 * Where a table's parts are kept and the append-only files they are built from:
 * personal bronze months, or one team's streams keyed by member and stream.
 */
export interface SilverShelf {
  root: string;
  files: BronzeMonth[];
}

/** A table whose stored month is behind bronze, and the events it still lacks. */
interface Behind {
  table: AnyTable;
  extends: StoredMonth<unknown> | null;
  from: number;
  events: LoggedEvent[];
}

const DAY_MS = 86_400_000;
const COLLECT_AFTER_BYTES = 8 * 1024 * 1024;
const TEAM_SHELVES = "team";

export const silverDir = () => resolve(palHome(), "records", "silver");

const tableDir = (name: string, root = silverDir()) => resolve(root, name);

const monthFile = (root: string, name: string, month: string) =>
  resolve(tableDir(name, root), `${month}.json`);

/** Each team's tables, kept apart from the personal ones: `records/silver/team/<team>/<table>/<member>/<stream>.json`. */
export const teamSilverDir = (home: string, team: string) =>
  resolve(home, "records", "silver", TEAM_SHELVES, team);

function firstMonthOf(window: SilverWindow, asOf: Date): string {
  if (window === "all") return "";

  return new Date(asOf.getTime() - window.days * DAY_MS).toISOString().slice(0, 7);
}

function storedMonth<Part>(
  root: string,
  name: string,
  month: string
): StoredMonth<Part> | null {
  try {
    return JSON.parse(readFileSync(monthFile(root, name, month), "utf-8"));
  } catch {
    return null;
  }
}

const reads = (table: AnyTable, type: string) => table.types.includes(type as EventType);

/** Every event of the table's types in the month, parsing no line of another type. */
function eventsFor(table: AnyTable, bronze: BronzeMonth): LoggedEvent[] {
  const events: LoggedEvent[] = [];
  scanMonth(
    bronze,
    0,
    (type) => reads(table, type),
    (event) => events.push(event)
  );

  return events;
}

function currentStored(
  root: string,
  table: AnyTable,
  month: string
): StoredMonth<unknown> | null {
  const found = storedMonth<unknown>(root, table.name, month);

  return found?.version === table.version ? found : null;
}

/** Where the table's month must be read from: past its last read when bronze only grew since. */
function behind(
  table: AnyTable,
  bronze: BronzeMonth,
  stored: StoredMonth<unknown> | null
): Behind {
  const read = stored?.read;
  const grewOnly = read !== undefined && monthFingerprint(bronze, read) === stored?.tail;

  return grewOnly
    ? { table, extends: stored, from: read, events: [] }
    : { table, extends: null, from: 0, events: [] };
}

/** Each lagging table's events from one scan of the bytes the furthest-behind one lacks. */
function scanFor(lagging: Behind[], bronze: BronzeMonth): number {
  return scanMonth(
    bronze,
    Math.min(...lagging.map((b) => b.from)),
    (type) => lagging.some((b) => reads(b.table, type)),
    (event, at) => {
      for (const b of lagging) {
        if (at >= b.from && reads(b.table, event.type)) b.events.push(event);
      }
    }
  );
}

function stored(
  root: string,
  b: Behind,
  bronze: BronzeMonth,
  { end, tail }: { end: number; tail: string }
) {
  const added = b.table.fromMonth(b.events);
  const part = b.extends && b.table.merge ? b.table.merge(b.extends.part, added) : added;
  const { size, mtimeMs } = statSync(bronze.file);
  const read = b.table.merge ? { read: end, tail } : {};
  const file = monthFile(root, b.table.name, bronze.month);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({ version: b.table.version, size, mtimeMs, ...read, part })
  );

  return part;
}

/**
 * Every table's part of one bronze month, bringing each stale one up to date
 * from a single scan: each line is parsed at most once, and only if some
 * table reads its type.
 */
function partsOfMonth(
  tables: AnyTable[],
  bronze: BronzeMonth,
  root = silverDir()
): { parts: unknown[]; scanned: number } {
  const { size, mtimeMs } = statSync(bronze.file);
  const kept = tables.map((table) => currentStored(root, table, bronze.month));
  const isFresh = (k: StoredMonth<unknown> | null) =>
    k?.size === size && k.mtimeMs === mtimeMs;
  const lagging = tables.flatMap((table, i) =>
    isFresh(kept[i]) ? [] : [behind(table, bronze, kept[i])]
  );
  if (lagging.length === 0) return { parts: kept.map((k) => k?.part), scanned: 0 };
  const end = scanFor(lagging, bronze);
  const tail = monthFingerprint(bronze, end);
  const built = new Map(
    lagging.map((b) => [b.table, stored(root, b, bronze, { end, tail })])
  );

  return {
    parts: tables.map((table, i) =>
      built.has(table) ? built.get(table) : kept[i]?.part
    ),
    scanned: end - Math.min(...lagging.map((b) => b.from)),
  };
}

const builtMonth = <Part>(
  table: SilverTable<Part, unknown>,
  bronze: BronzeMonth,
  root?: string
) => partsOfMonth([table as AnyTable], bronze, root).parts[0] as Part;

/** A past month's part as it stood at `asOf`, never stored: only the present is kept. */
function monthAsOf<Part>(
  table: SilverTable<Part, unknown>,
  bronze: BronzeMonth,
  asOf: string
): Part {
  return table.fromMonth(
    eventsFor(table as AnyTable, bronze).filter((e) => e.ts <= asOf)
  );
}

function monthsRead(
  table: SilverTable<unknown, unknown>,
  at: Date,
  since?: Date
): BronzeMonth[] {
  const windowStart = firstMonthOf(table.window, at);
  const sinceMonth = since?.toISOString().slice(0, 7) ?? "";

  return monthsOf(table.source).filter(
    (m) => m.month >= windowStart && m.month >= sinceMonth
  );
}

const monthsOf = (source: AnyTable["source"]) =>
  source === "event-text" ? eventTextMonths() : bronzeMonths();

export interface MonthCheck {
  month: string;
  matches: boolean;
}

/**
 * Each month a read of the table returns, compared with that month built again
 * from all of its bronze: a mismatch is a merge that broke its contract, or a
 * fromMonth change shipped without a version bump.
 */
export function verifySilver<Part, Event extends { type: string }>(
  table: SilverTable<Part, unknown, Event>,
  shelf?: SilverShelf
): MonthCheck[] {
  const any = table as unknown as AnyTable;
  const files = shelf ? shelf.files : monthsRead(any, new Date());

  return files.map((bronze) => ({
    month: bronze.month,
    matches: Bun.deepEquals(
      builtMonth(any, bronze, shelf?.root),
      any.fromMonth(eventsFor(any, bronze))
    ),
  }));
}

/** The table over every file of the shelf, each part kept and brought up to date like a bronze month. */
export function readShelf<Part, Table, Event extends { type: string }>(
  table: SilverTable<Part, Table, Event>,
  shelf: SilverShelf
): Table {
  const any = table as unknown as AnyTable;

  return table.combine(
    shelf.files.map((file) => builtMonth(any, file, shelf.root) as Part)
  );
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

/** Bring every given table up to date with bronze, reading each month once for all of them. */
export function refreshTables(tables: readonly AnyTable[]): void {
  const now = new Date();

  for (const source of [undefined, "event-text"] as const) {
    const fromSource = tables.filter((t) => t.source === source);
    if (fromSource.length === 0) continue;

    for (const bronze of monthsOf(source)) {
      const reading = fromSource.filter(
        (t) => bronze.month >= firstMonthOf(t.window, now)
      );
      // Bun collects lazily: without this a cold refresh holds every finished month's garbage, twice the live peak.
      if (partsOfMonth(reading, bronze).scanned > COLLECT_AFTER_BYTES) Bun.gc(true);
    }
  }
}

/** A stored month the table can no longer read: `2026-05.json` sorts before `2026-06`. */
const outsideWindow = (table: AnyTable, file: string, now: Date) =>
  file < firstMonthOf(table.window, now);

/** Remove what no table reads: a table no longer registered, and months before a table's window. */
export function pruneSilver(tables: readonly AnyTable[], now: Date = new Date()): void {
  if (!existsSync(silverDir())) return;
  const byName = new Map(tables.map((t) => [t.name, t]));

  for (const name of readdirSync(silverDir())) {
    if (name === TEAM_SHELVES) continue;
    const table = byName.get(name);
    if (!table) {
      rmSync(tableDir(name), { recursive: true });
      continue;
    }

    for (const file of readdirSync(tableDir(name)))
      if (outsideWindow(table, file, now)) rmSync(resolve(tableDir(name), file));
  }
}

/** Drop what a table keeps, so the next read builds it from bronze alone. */
export function forgetSilver(name: string): void {
  if (existsSync(tableDir(name))) rmSync(tableDir(name), { recursive: true });
}
