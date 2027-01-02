import { EVENT_FIELDS } from "../bronze/event-fields";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const forgottenTable = eventsOfTypeTable({
  name: "forgotten",
  summary: "Every event the user told PAL to forget, or to count again",
  type: "forgotten",
  kept: EVENT_FIELDS.forgotten,
});

/** The ids the user told PAL to forget and has not taken back. */
export function forgottenIds(): Set<string> {
  const undone = new Map<string, boolean>();

  for (const event of eventsFrom(forgottenTable, new Date(0)))
    undone.set(String(event.target), event.undone === true);

  return new Set([...undone].flatMap(([id, back]) => (back ? [] : [id])));
}
