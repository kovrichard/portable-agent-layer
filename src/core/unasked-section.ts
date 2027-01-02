/**
 * The part of a reply where a proactive agent lists what it did beyond the
 * request. The rule that asks for it and the reader that counts it share this
 * heading, so neither can change without the other.
 */

import { isClosingLine } from "./closing-line";

export const UNASKED_HEADING = "Done without being asked";

export interface UnaskedItem {
  text: string;
  /** The commits the item names, as short or full hashes; empty when it names none. */
  commits: string[];
}

interface Heading {
  indent: number;
  isBullet: boolean;
  /** What follows the heading on its own line. */
  rest: string;
}

interface Bullet {
  indent: number;
  text: string;
}

/** Anchored to the line's start: a quoted rule, a table cell or a sentence about the heading is not one. */
const HEADING = new RegExp(
  String.raw`^(?<lead>[^\p{L}\p{N}>|"'“„\x60]*)${UNASKED_HEADING}[*_]*(?<rest>\s*$|\s*[:(,–—-].*$)`,
  "iu"
);
const BULLET = /^(?<indent>\s*)(?:[-*+]|\d+[.)])\s+(?<text>.*)$/;
const FENCE = /^\s*(?:```|~~~)/;
const COMMIT = /(?:`|\bgit revert |\bcommit )([0-9a-f]{7,40})\b(?!\.\w)/g;
const SAYS_NOTHING = /^\W*(?:nothing|none|n\/a)\b/i;
const LEADS_INTO_A_LIST = /(?:^|[:)])[\s*_]*$/;
const IS_BARE = /^[\s*_:]*$/;
const OTHER_HEADING = /^\s*(?:#|\*\*[^*]+\*\*:?\s*$)/;
const TABLE_ROW = /^(?<indent>\s*)\|(?<cells>.*)$/;
const TABLE_RULE = /^\s*\|[\s:|]*-{2,}[\s:|-]*$/;

const isBlank = (line: string | undefined) => line === undefined || line.trim() === "";
const indentOf = (line: string) => line.length - line.trimStart().length;

function withoutFencedCode(lines: string[]): string[] {
  let fenced = false;

  return lines.filter((line) => {
    const edge = FENCE.test(line);
    if (edge) fenced = !fenced;

    return !edge && !fenced;
  });
}

function headingOf(line: string): Heading | null {
  const found = HEADING.exec(line)?.groups;
  if (!found) return null;

  return { indent: indentOf(line), isBullet: BULLET.test(line), rest: found.rest };
}

function bulletOf(line: string | undefined): Bullet | null {
  const found = line === undefined ? null : BULLET.exec(line)?.groups;

  return found ? { indent: found.indent.length, text: found.text } : null;
}

function commitsIn(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(COMMIT), (match) => match[1]))];
}

const namesACommit = (text: string) => commitsIn(text).length > 0;

const firstWritten = (lines: string[]) => lines.findIndex((line) => !isBlank(line));

function rowAsBullet(line: string): string {
  const row = TABLE_ROW.exec(line)?.groups;
  if (!row) return line;
  const cells = row.cells.split("|").map((cell) => cell.trim());

  return `${row.indent}- ${cells.filter(Boolean).join(" · ")}`;
}

/** Tables without their header, one bullet per row, so they read as lists. */
function rowsAsBullets(lines: string[]): string[] {
  const isRule = (line = "") => TABLE_RULE.test(line);

  return lines
    .filter((line, at) => !isRule(line) && !isRule(lines[at + 1]))
    .map(rowAsBullet);
}

/** The heading's list, when one belongs to it: right below it, or after a gap it leads into. */
function listBelow(heading: Heading, below: string[]): string[] | null {
  const start = firstWritten(below);
  const first = bulletOf(below[start]);
  if (!first) return null;

  if (heading.isBullet && first.indent <= heading.indent) return null;

  if (start > 0 && !LEADS_INTO_A_LIST.test(heading.rest)) return null;

  return below.slice(start);
}

/** One text per top bullet, its nested lines included, up to the first line that is not the list's. */
function itemsOf(list: string[]): string[] {
  const top = bulletOf(list[0])?.indent ?? 0;
  const items: string[] = [];

  for (const line of list) {
    if (isBlank(line)) continue;
    const bullet = bulletOf(line);

    if (bullet?.indent === top) items.push(bullet.text);
    else if (indentOf(line) > top) items.push(`${items.pop()} ${line.trim()}`);
    else break;
  }

  return items;
}

function splitAfterParagraph(lines: string[]): [paragraph: string[], after: string[]] {
  const end = lines.findIndex((line) => isBlank(line) || bulletOf(line) !== null);

  return end === -1 ? [lines, []] : [lines.slice(0, end), lines.slice(end)];
}

/** The sentence after the heading, to the end of its paragraph. */
function sentenceOf(heading: Heading, below: string[]): string {
  const [wrapped] = splitAfterParagraph(below);

  return [heading.rest, ...wrapped]
    .join(" ")
    .replace(/^[\s*_:,–—-]+/, "")
    .trim();
}

/** What a paragraph under a bare heading holds: the item itself when it names a commit, else the list it introduces. */
function textsOfParagraph(heading: Heading, below: string[]): string[] {
  const [paragraph, after] = splitAfterParagraph(below.slice(firstWritten(below)));
  const isAnotherSection = paragraph.length === 0 || OTHER_HEADING.test(paragraph[0]);
  if (!IS_BARE.test(heading.rest) || isAnotherSection) return [];
  const text = paragraph.map((line) => line.trim()).join(" ");
  if (namesACommit(text) || SAYS_NOTHING.test(text)) return [text];
  const items = itemsOf(listBelow(heading, after) ?? []);

  return items.some(namesACommit) ? items : [];
}

function textsOf(heading: Heading, below: string[]): string[] {
  const list = listBelow(heading, below);
  if (list) return itemsOf(list);
  const texts = textsOfParagraph(heading, below);

  return texts.length > 0 ? texts : [sentenceOf(heading, below)];
}

function sectionItems(heading: Heading, below: string[]): UnaskedItem[] {
  const shared = commitsIn(heading.rest);

  return textsOf(heading, below)
    .filter((text) => text !== "" && !SAYS_NOTHING.test(text))
    .map((text) => {
      const own = commitsIn(text);

      return { text, commits: own.length > 0 ? own : shared };
    });
}

const BEFORE_HEADING_IN_LINE = new RegExp(
  String.raw`(?<=[.!?][*_]*)\s+(?=[*_]*${UNASKED_HEADING}[*_]*\s*:)`,
  "iu"
);

/** A short reply is its closing line alone, so the heading may follow a sentence in it. */
const headingApart = (line: string): string[] =>
  isClosingLine(line) ? line.split(BEFORE_HEADING_IN_LINE) : [line];

export function unaskedItems(reply: string): UnaskedItem[] {
  const lines = withoutFencedCode(reply.split("\n")).flatMap(headingApart);

  return lines.flatMap((line, at) => {
    const heading = headingOf(line);

    return heading ? sectionItems(heading, rowsAsBullets(lines.slice(at + 1))) : [];
  });
}
