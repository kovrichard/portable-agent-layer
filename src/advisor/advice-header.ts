/**
 * The first line `pal cli advise` prints. A transcript reader finds earlier
 * advice by this line, whatever command line ran it.
 */

import type { FittedHistory } from "./history";

const ADVICE_HEADER = /^Advisor(?: \([^)\n]+\))? read \d+ entries/m;

function cutNote(history: FittedHistory): string {
  const cuts = [
    history.trimmedEntries && `${history.trimmedEntries} shortened`,
    history.omittedEntries && `${history.omittedEntries} omitted`,
  ].filter(Boolean);

  return cuts.length ? ` (${cuts.join(", ")})` : "";
}

export function adviceHeader(history: FittedHistory, model?: string): string {
  const by = model ? ` (${model})` : "";

  return `Advisor${by} read ${history.entries} entries${cutNote(history)}:`;
}

export const isAdviceOutput = (text: string) => ADVICE_HEADER.test(text);
