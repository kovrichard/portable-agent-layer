/**
 * The markdown line an ISC is shown as: `- [ ] ISC-k7m2: text`. The escaping
 * keeps a multi-paragraph criterion on one line.
 */

/** An idea is noted but not committed to: it stays out of every open list until promoted. */
export type IscStatus = "idea" | "open" | "done" | "retired";

export const ISC_BOX: Record<IscStatus, string> = {
  idea: "[?]",
  open: "[ ]",
  done: "[x]",
  retired: "[~]",
};

export function statusFromBox(box: string): IscStatus {
  if (box.toLowerCase() === "x") return "done";

  if (box === "~") return "retired";

  if (box === "?") return "idea";

  return "open";
}

/** Lowercase base32 without i, l, o, u, so an id reads back unambiguously. */
export const ID_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

export const allDigits = (id: string) => /^\d+$/.test(id);

export interface Isc {
  /** Four random characters for a new ISC; older ones keep their number. */
  id: string;
  /** Required on new tickets (at most 8 words); tickets filed before titles have none. */
  title?: string;
  text: string;
  status: IscStatus;
}

const TITLED = /^\*\*(.+?)\*\*\s*([\s\S]*)$/;

function titleAndText(stored: string): Pick<Isc, "title" | "text"> {
  const m = TITLED.exec(stored);

  return m ? { title: m[1], text: m[2] } : { text: stored };
}

/**
 * An ISC is one markdown line, so a newline in its text would end the record
 * and strand every paragraph after it as unparseable debris. Backslashes are
 * escaped first so that decoding a literal "\n" in a regex cannot be mistaken
 * for the separator.
 */
export function encodeIscText(text: string): string {
  return text
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .replaceAll("\n", "\\n");
}

const ISC_UNESCAPE: Record<string, string> = { n: "\n", "\\": "\\" };

export function decodeIscText(stored: string): string {
  return stored.replaceAll(/\\(.)/g, (whole, ch) => ISC_UNESCAPE[ch] ?? whole);
}

const ISC_LINE = /^-\s+\[( |x|~|\?)\]\s+ISC-([0-9a-z]+):\s+(.+)$/i;

/** The start of one ticket's line, whatever its box. */
export const iscLineStart = (id: string) =>
  new RegExp(String.raw`^-\s+\[[ x~?]\]\s+ISC-${id}:`, "i");

/** " · by Nora · closed by Alex": who a teammate's ticket came from, never part of its text. */
const BYLINE = /(?: · (?:closed )?by [^·]+)+$/;

export const withByline = (line: string, byline: string | undefined) =>
  byline ? `${line} · ${byline}` : line;

export function isIscLine(line: string): boolean {
  return ISC_LINE.test(line);
}

export function parseIscs(criteria: string): Isc[] {
  const out: Isc[] = [];

  for (const line of criteria.split("\n")) {
    const m = ISC_LINE.exec(line);
    if (m)
      out.push({
        id: m[2].toLowerCase(),
        ...titleAndText(decodeIscText(m[3].replace(BYLINE, "").trim())),
        status: statusFromBox(m[1]),
      });
  }

  return out;
}

export function iscLine(isc: Isc): string {
  const stored = isc.title ? `**${isc.title}** ${isc.text}` : isc.text;

  return `- ${ISC_BOX[isc.status]} ISC-${isc.id}: ${encodeIscText(stored)}`;
}
