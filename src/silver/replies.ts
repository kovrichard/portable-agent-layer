import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const repliesTable = eventsOfTypeTable({
  name: "replies",
  summary:
    "The turn, session and project of each reply, and whether it ended with the closing line",
  type: "reply",
  kept: ["turn", "closingLine", "session", "project"],
});

export const loggedReplies = (since: Date): LoggedEvent[] =>
  eventsFrom(repliesTable, since);
