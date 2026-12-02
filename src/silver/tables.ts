import { machineNamesTable } from "./machines";
import { modelCallsTable } from "./model-calls";
import { palInferenceTable } from "./pal-inference";
import { readSilver, type SilverTable } from "./silver";

export const SILVER_TABLES: readonly SilverTable<unknown, unknown>[] = [
  machineNamesTable as SilverTable<unknown, unknown>,
  modelCallsTable as SilverTable<unknown, unknown>,
  palInferenceTable as SilverTable<unknown, unknown>,
];

export const silverTableNamed = (name: string) =>
  SILVER_TABLES.find((table) => table.name === name);

/** Bring every table up to date with bronze, so the next read only reads its files. */
export function refreshSilver(): void {
  for (const table of SILVER_TABLES) readSilver(table);
}
