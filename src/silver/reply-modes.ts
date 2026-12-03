import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const replyModesTable = eventsOfTypeTable({
  name: "reply-modes",
  summary: "Which mode each reply answered its turn in",
  type: "reply",
  kept: ["turn", "mode"],
});

export const replyModesSince = (since: Date): LoggedEvent[] =>
  eventsFrom(replyModesTable, since);
