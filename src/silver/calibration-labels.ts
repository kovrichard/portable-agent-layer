import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const calibrationLabelsTable = eventsOfTypeTable({
  name: "calibration-labels",
  summary: "Every calibration answer the user gave or undid",
  type: "calibration_label",
  kept: EVENT_FIELDS.calibration_label,
});

export const calibrationLabelEvents = (): LoggedEvent[] =>
  eventsFrom(calibrationLabelsTable, new Date(0));
