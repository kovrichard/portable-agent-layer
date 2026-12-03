import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const contextCallsTable = eventsOfTypeTable({
  name: "context-calls",
  summary: "Every model call with its session, model and how full its context was",
  type: "model_call",
  kept: [
    "session",
    "runtime",
    "sidechain",
    "entrypoint",
    "model",
    "inputTokens",
    "cacheRead",
    "cacheWrite5m",
    "cacheWrite1h",
  ],
});

export const contextCallsSince = (since: Date): LoggedEvent[] =>
  eventsFrom(contextCallsTable, since);
