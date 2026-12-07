import { readSilver, type SilverTable } from "./silver";

interface ShareText {
  id: string;
  text: string;
}

/** The text of each event team share rules can choose, by id: what the preview scans for credentials. */
export const shareTextsTable: SilverTable<ShareText[], Map<string, string>> = {
  name: "share-texts",
  summary:
    "The text of every ticket, decision and project event: what team share rules scan for credentials",
  version: 1,
  window: "all",
  source: "event-text",
  types: ["ticket", "decision", "project"],
  fromMonth: (rows) =>
    rows.map(({ id, ts: _ts, type: _type, ...text }) => ({
      id,
      text: JSON.stringify(text),
    })),
  combine: (parts) => new Map(parts.flat().map((row) => [row.id, row.text])),
  merge: (earlier, later) => [...earlier, ...later],
};

export const shareTexts = (since: Date): Map<string, string> =>
  readSilver(shareTextsTable, undefined, since);
