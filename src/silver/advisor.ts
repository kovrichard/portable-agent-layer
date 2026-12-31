import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";
import { readSilver, type SilverTable } from "./silver";

export const advisorEventsTable = eventsOfTypeTable({
  name: "advisor-events",
  summary: "Every advisor call and the user's rating of it",
  type: ["advisor_call", "advisor_rating"],
  kept: ["session", ...EVENT_FIELDS.advisor_call, ...EVENT_FIELDS.advisor_rating],
});

export const advisorEvents = (since: Date): LoggedEvent[] =>
  eventsFrom(advisorEventsTable, since);

interface AdviceText {
  id: string;
  advice: string;
}

export const adviceTextsTable: SilverTable<AdviceText[], Map<string, string>> = {
  name: "advice-texts",
  summary: "The text of every advice the advisor gave, by its advisor_call id",
  version: 1,
  window: "all",
  source: "event-text",
  types: ["advisor_call"],
  fromMonth: (rows) =>
    rows.map(({ id, advice }) => ({
      id,
      advice: typeof advice === "string" ? advice : "",
    })),
  combine: (parts) => new Map(parts.flat().map((row) => [row.id, row.advice])),
  merge: (earlier, later) => [...earlier, ...later],
};

export const adviceTexts = (since: Date): Map<string, string> =>
  readSilver(adviceTextsTable, undefined, since);
