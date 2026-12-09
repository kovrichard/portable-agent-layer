import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";
import { readSilver, type SilverTable } from "./silver";

export const teamSyncsTable = eventsOfTypeTable({
  name: "team-syncs",
  summary:
    "Each team sync and repair: what it uploaded, took in, refused and found missing",
  type: "team_sync",
  kept: ["team", "pushed", "pulled", "rejected", "gaps", "repaired"],
  window: { days: 30 },
});

export interface TeamSyncText {
  refused: string[];
  missing: string[];
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(String) : [];

/** The items each team sync refused and found missing, by event id. */
export const teamSyncTextsTable: SilverTable<
  (TeamSyncText & { id: string })[],
  Map<string, TeamSyncText>
> = {
  name: "team-sync-texts",
  summary: "The items each team sync refused and found missing, by event id",
  version: 1,
  window: { days: 30 },
  source: "event-text",
  types: ["team_sync"],
  fromMonth: (rows) =>
    rows.map((row) => ({
      id: row.id,
      refused: strings(row.refused),
      missing: strings(row.missing),
    })),
  combine: (parts) => new Map(parts.flat().map(({ id, ...text }) => [id, text])),
  merge: (earlier, later) => [...earlier, ...later],
};

export const teamSyncsSince = (since: Date): LoggedEvent[] =>
  eventsFrom(teamSyncsTable, since);

export const teamSyncTexts = (since: Date): Map<string, TeamSyncText> =>
  readSilver(teamSyncTextsTable, undefined, since);
