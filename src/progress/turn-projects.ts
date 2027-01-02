/** Which project each labelled turn belongs to: the turn log names only its session. */

import type { LoggedEvent } from "../bronze/events";
import type { Turn } from "../opinions/adaptation-turns";
import { measuredTurns } from "../silver/turns";
import { projectNames } from "./project-names";

const HOUR_MS = 3_600_000;

/** The turn log and the event log stamp the same message a few milliseconds apart, either one first. */
function nearest(turn: Turn, events: LoggedEvent[]): LoggedEvent | undefined {
  const distance = (event: LoggedEvent) =>
    Math.abs(Date.parse(event.ts) - Date.parse(turn.ts));

  return events
    .filter((event) => event.session === turn.session)
    .sort((a, b) => distance(a) - distance(b))[0];
}

/** Each turn's project as it is called now, or null outside a known one; `turns` are oldest first. */
export function projectsOfTurns(turns: Turn[]): (string | null)[] {
  if (turns.length === 0) return [];
  const events = measuredTurns(new Date(Date.parse(turns[0].ts) - HOUR_MS));

  return turns.map((turn) => {
    const project = nearest(turn, events)?.project;

    return project ? (projectNames(project)?.[0] ?? null) : null;
  });
}
