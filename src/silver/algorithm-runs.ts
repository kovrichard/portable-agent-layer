import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const algorithmRunsTable = eventsOfTypeTable({
  name: "algorithm-runs",
  summary: "Every ALGORITHM run change, its node, turn and verdict",
  type: "algorithm_run",
  kept: ["session", ...EVENT_FIELDS.algorithm_run],
});

export const algorithmRunsSince = (since: Date): LoggedEvent[] =>
  eventsFrom(algorithmRunsTable, since);
