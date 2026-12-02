import type { LoggedEvent } from "../bronze/events";

/** The first row of each id in order: merging two runs of rows equals one run over both. */
export function firstPerId<T extends { id: string }>(rows: T[]): T[] {
  const byId = new Map<string, T>();

  for (const row of rows) if (!byId.has(row.id)) byId.set(row.id, row);

  return [...byId.values()];
}

/** One row per id, where it first came, holding its latest copy: merging two runs equals one run over both. */
export function lastPerId<T>(rows: T[], idOf: (row: T) => string): T[] {
  return [...new Map(rows.map((row) => [idOf(row), row])).values()];
}

/** The event with only the named fields. */
export function slim(event: LoggedEvent, kept: ReadonlySet<string>): LoggedEvent {
  return Object.fromEntries(
    Object.entries(event).filter(([key]) => kept.has(key))
  ) as LoggedEvent;
}
