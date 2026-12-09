import { EVENT_FIELDS } from "../bronze/event-fields";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const answerLabelsTable = eventsOfTypeTable({
  name: "answer-labels",
  summary:
    "What the user meant by each answer in their own words: agreed, picked another option, rejected all, asked back, a new direction or unrelated",
  type: "answer_labelled",
  kept: EVENT_FIELDS.answer_labelled,
});

/** The latest label of each question, keyed by its call's tool use id and its place in the call. */
export function answerLabelsSince(
  since: Date
): Map<string, { label: string; by: string }> {
  return new Map(
    eventsFrom(answerLabelsTable, since).map((e) => [
      `${e.toolUseId}:${e.index}`,
      { label: String(e.label), by: String(e.by) },
    ])
  );
}
