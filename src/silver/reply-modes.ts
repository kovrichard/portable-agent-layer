import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const replyModesTable = eventsOfTypeTable({
  name: "reply-modes",
  summary: "Which mode each reply answered its turn in, with its session and project",
  type: "reply",
  version: 2,
  kept: ["turn", "mode", "session", "project"],
});

export const replyModesSince = (since: Date): LoggedEvent[] =>
  eventsFrom(replyModesTable, since);
