import type { LoggedEvent } from "../bronze/events";
import { type UnaskedItem, unaskedItems } from "../core/unasked-section";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

/** One thing a reply lists as done without being asked. */
export interface UnaskedWork extends UnaskedItem {
  id: string;
  /** The reply event that lists it, which knows the session and the project. */
  reply: string;
  ts: string;
}

const TEXT_MAX = 200;

function workListedIn({ id, ts, reply }: LoggedEvent): UnaskedWork[] {
  if (typeof reply !== "string") return [];

  return unaskedItems(reply).map(({ text, commits }, index) => ({
    id: `${id}:${index}`,
    reply: id,
    ts,
    text: text.slice(0, TEXT_MAX),
    commits,
  }));
}

export const unaskedWorkTable: SilverTable<UnaskedWork[], UnaskedWork[]> = {
  name: "unasked-work",
  summary: "What each reply lists as done without being asked, with the commits it names",
  version: 2,
  window: "all",
  source: "event-text",
  types: ["reply"],
  fromMonth: (rows) => firstPerId(rows.flatMap(workListedIn)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

export const unaskedWorkSince = (since: Date): UnaskedWork[] =>
  readSilver(unaskedWorkTable, undefined, since);
