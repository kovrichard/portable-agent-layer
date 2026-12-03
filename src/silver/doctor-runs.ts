import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const doctorRunsTable = eventsOfTypeTable({
  name: "doctor-runs",
  summary: "Every doctor run, with the checks that failed or warned",
  type: "doctor_run",
  kept: EVENT_FIELDS.doctor_run,
});

export const doctorRunsSince = (since: Date): LoggedEvent[] =>
  eventsFrom(doctorRunsTable, since);
