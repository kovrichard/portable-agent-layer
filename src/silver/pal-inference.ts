import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { readSilver, type SilverTable } from "./silver";

const PAL_CALL_TYPES = ["inference_call", "judge_call"] as const;

const KEPT = new Set<string>([
  "id",
  "ts",
  "type",
  ...PAL_CALL_TYPES.flatMap((type) => EVENT_FIELDS[type] as readonly string[]),
]);

/** The call with only what a usage report reads; an id seen twice is one call. */
function slimCalls(events: LoggedEvent[]): LoggedEvent[] {
  const byId = new Map<string, LoggedEvent>();

  for (const event of events) {
    const slim = Object.fromEntries(
      Object.entries(event).filter(([key]) => KEPT.has(key))
    ) as LoggedEvent;
    byId.set(event.id, slim);
  }

  return [...byId.values()];
}

export const palInferenceTable: SilverTable<LoggedEvent[], LoggedEvent[]> = {
  name: "pal-inference",
  summary: "PAL's own inference and System One calls, with only what usage reads",
  version: 1,
  window: "all",
  types: PAL_CALL_TYPES,
  fromMonth: slimCalls,
  combine: (parts) => parts.flat(),
};

export const palInferenceCalls = (asOf?: Date): LoggedEvent[] =>
  readSilver(palInferenceTable, asOf);

/** Every call from `since`'s month on. */
export const palInferenceCallsSince = (since: Date): LoggedEvent[] =>
  readSilver(palInferenceTable, undefined, since);
