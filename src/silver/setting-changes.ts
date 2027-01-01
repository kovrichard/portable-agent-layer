import { eventsOfTypeTable } from "./events-of-type";
import { readSilver, type SilverTable } from "./silver";

export interface SettingChange {
  ts: string;
  key: string;
  value: unknown;
}

export const settingKeysTable = eventsOfTypeTable({
  name: "setting-keys",
  summary: "When each setting was changed",
  type: "setting",
  kept: ["key"],
});

interface SettingValue {
  id: string;
  value: unknown;
}

export const settingValuesTable: SilverTable<SettingValue[], Map<string, unknown>> = {
  name: "setting-values",
  summary: "What each setting was changed to, by its setting event id",
  version: 1,
  window: "all",
  source: "event-text",
  types: ["setting"],
  fromMonth: (rows) => rows.map(({ id, value }) => ({ id, value })),
  combine: (parts) => new Map(parts.flat().map((row) => [row.id, row.value])),
  merge: (earlier, later) => [...earlier, ...later],
};

/** Every change made through `pal cli settings set`, oldest first. */
export function settingChanges(): SettingChange[] {
  const values = readSilver(settingValuesTable);

  return readSilver(settingKeysTable)
    .map(({ id, ts, key }) => ({ ts, key: String(key), value: values.get(id) }))
    .sort((a, b) => a.ts.localeCompare(b.ts));
}
