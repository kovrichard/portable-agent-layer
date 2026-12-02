/**
 * Silver: every table PAL reads and displays, built from bronze and owning
 * nothing bronze lacks. Each table is kept as one small file per bronze month,
 * rebuilt only when that month's file changed, so a read parses only what is
 * new. Deleting records/silver loses nothing: the next read rebuilds it.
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
}

interface StoredMonth<Part> {
  version: number;
  size: number;
  mtimeMs: number;
  part: Part;
}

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

function builtMonth<Part>(table: SilverTable<Part, unknown>, bronze: BronzeMonth): Part {
  const { size, mtimeMs } = statSync(bronze.file);
  const stored = storedMonth<Part>(table.name, bronze.month);
  const fresh =
    stored?.version === table.version &&
    stored.size === size &&
    stored.mtimeMs === mtimeMs;
  if (fresh) return stored.part;
  const part = table.fromMonth(ofTypes(table, eventsOfMonth(bronze)));
  mkdirSync(tableDir(table.name), { recursive: true });
  writeFileSync(
    monthFile(table.name, bronze.month),
    JSON.stringify({ version: table.version, size, mtimeMs, part })
  );

  return part;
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

/**
 * The table as it stands now, or as bronze held it at `asOf` for time travel.
 * Only months inside the table's window are read.
 */
export function readSilver<Part, Table>(
  table: SilverTable<Part, Table>,
  asOf?: Date
): Table {
  const at = asOf ?? new Date();
  const from = firstMonthOf(table.window, at);
  const atMonth = at.toISOString().slice(0, 7);
  const months = bronzeMonths().filter(
    (m) => m.month >= from && (!asOf || m.month <= atMonth)
  );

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
