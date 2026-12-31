import type { LoggedEvent } from "../bronze/events";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

export interface Revert {
  id: string;
  hash: string;
  /** The commits this one undoes. */
  reverts: string[];
}

function revertOf({ id, hash, reverts }: LoggedEvent): Revert[] {
  const undone = Array.isArray(reverts) ? (reverts as string[]) : [];

  return undone.length > 0 ? [{ id, hash: String(hash), reverts: undone }] : [];
}

export const revertsTable: SilverTable<Revert[], Revert[]> = {
  name: "reverts",
  summary: "Every commit that undoes others, with the commits it undoes",
  version: 1,
  window: "all",
  types: ["commit"],
  fromMonth: (events) => firstPerId(events.flatMap(revertOf)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

export const loggedReverts = (): Revert[] => readSilver(revertsTable);
