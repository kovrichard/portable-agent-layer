import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const projectChangesTable = eventsOfTypeTable({
  name: "project-changes",
  summary: "Every project bound, unbound or changed, and on which machine",
  type: "project",
  kept: ["machine", "project", ...EVENT_FIELDS.project],
});

export const projectChanges = (): LoggedEvent[] =>
  eventsFrom(projectChangesTable, new Date(0));
