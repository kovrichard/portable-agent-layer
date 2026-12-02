import type { LoggedEvent } from "../bronze/events";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

export interface Compaction {
  id: string;
  ts: string;
  session: string | null;
}

const compactionOf = ({ id, ts, session }: LoggedEvent): Compaction => ({
  id,
  ts,
  session,
});

export const compactionsTable: SilverTable<Compaction[], Compaction[]> = {
  name: "compactions",
  summary: "When each session's context was compacted",
  version: 1,
  window: "all",
  types: ["compaction"],
  fromMonth: (events) => firstPerId(events.map(compactionOf)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

/** Compactions of `since`'s month onward. */
export const compactionsSince = (since: Date): Compaction[] =>
  readSilver(compactionsTable, undefined, since);
