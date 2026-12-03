import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

/** Readers that need single calls look at recent days; anything older is read from the hourly model-calls. */
export const ROW_DAYS = 30;

export const modelCallRowsTable = eventsOfTypeTable({
  name: "model-call-rows",
  summary:
    "The last 30 days of model calls, one row each, with session, folder, model, tokens and cost",
  window: { days: ROW_DAYS },
  type: "model_call",
  kept: [
    "session",
    "cwd",
    "runtime",
    "sidechain",
    "entrypoint",
    "model",
    "inputTokens",
    "outputTokens",
    "cacheRead",
    "cacheWrite5m",
    "cacheWrite1h",
    "webSearches",
    "webFetches",
    "costUsd",
  ],
});

export const modelCallRowsSince = (since: Date): LoggedEvent[] =>
  eventsFrom(modelCallRowsTable, since);
