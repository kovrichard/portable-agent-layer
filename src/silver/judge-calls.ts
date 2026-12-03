import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const judgeCallsTable = eventsOfTypeTable({
  name: "judge-calls",
  summary: "Every System One judgment, with the session that asked for it",
  type: "judge_call",
  kept: ["session", ...EVENT_FIELDS.judge_call],
});

export const judgeCalls = (): LoggedEvent[] => eventsFrom(judgeCallsTable, new Date(0));
