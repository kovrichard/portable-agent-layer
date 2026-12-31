import type { LoggedEvent } from "../bronze/events";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

export interface Compaction {
  id: string;
  ts: string;
  session: string | null;
  runtime: string;
  trigger: unknown;
  contextTokens: unknown;
}

const compactionOf = ({
  id,
  ts,
  session,
  runtime,
  trigger,
  contextTokens,
}: LoggedEvent): Compaction => ({ id, ts, session, runtime, trigger, contextTokens });

/** A subagent's compaction is logged under the main session's id, whose context it leaves as it was. */
const isMainSessions = (event: LoggedEvent) => typeof event.agentId !== "string";

export const compactionsTable: SilverTable<Compaction[], Compaction[]> = {
  name: "compactions",
  summary:
    "When each session's context was compacted, what triggered it and how full it was",
  version: 3,
  window: "all",
  types: ["compaction"],
  fromMonth: (events) => firstPerId(events.filter(isMainSessions).map(compactionOf)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

/** Compactions of `since`'s month onward. */
export const compactionsSince = (since: Date): Compaction[] =>
  readSilver(compactionsTable, undefined, since);
