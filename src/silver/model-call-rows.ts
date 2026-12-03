import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const modelCallRowsTable = eventsOfTypeTable({
  name: "model-call-rows",
  summary:
    "Every model call, one row each, with its session, folder, model, tokens and cost",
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
