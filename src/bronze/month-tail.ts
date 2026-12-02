import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import type { BronzeMonth, LoggedEvent } from "./events";

const NEWLINE = 0x0a;
const OPEN_BRACE = 0x7b;
const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const FINGERPRINT_BYTES = 4096;
const CHUNK_BYTES = 8 * 1024 * 1024;
const TYPE_KEY = Buffer.from(',"type":"');
const TYPE_WITHIN_BYTES = 200;

export type WantsType = (type: string) => boolean;

/** A parsed event and the byte its line starts at. */
export type OnEvent = (event: LoggedEvent, at: number) => void;

function bytesOf(file: string, from: number, to?: number): Buffer {
  const fd = openSync(file, "r");

  try {
    const until = Math.min(to ?? Number.POSITIVE_INFINITY, fstatSync(fd).size);
    const bytes = Buffer.alloc(Math.max(0, until - from));
    readSync(fd, bytes, 0, bytes.length, from);

    return bytes;
  } finally {
    closeSync(fd);
  }
}

/**
 * The line's top-level type read off its bytes, before any nested object, or
 * null when the line does not start the way PAL writes an event.
 */
export function typeOfLine(bytes: Buffer, start: number, end: number): string | null {
  const key = bytes.indexOf(TYPE_KEY, start);
  if (key < 0 || key >= Math.min(end, start + TYPE_WITHIN_BYTES)) return null;

  if (bytes.subarray(start + 1, key).includes(OPEN_BRACE)) return null;
  const valueStart = key + TYPE_KEY.length;
  const valueEnd = bytes.indexOf(QUOTE, valueStart);
  if (valueEnd < 0 || valueEnd >= end) return null;

  if (bytes.subarray(valueStart, valueEnd).includes(BACKSLASH)) return null;

  return bytes.toString("latin1", valueStart, valueEnd);
}

function parsedLine(bytes: Buffer, start: number, end: number): LoggedEvent | null {
  try {
    return JSON.parse(bytes.toString("utf-8", start, end)) as LoggedEvent;
  } catch {
    return null;
  }
}

function wantedEvent(
  bytes: Buffer,
  start: number,
  end: number,
  wants: WantsType
): LoggedEvent | null {
  const type = typeOfLine(bytes, start, end);
  if (type !== null && !wants(type)) return null;
  const event = parsedLine(bytes, start, end);

  return event && wants(event.type) ? event : null;
}

/** Hands on every wanted event among the whole lines of `bytes`, returning where the last one ended. */
function scanLines(
  bytes: Buffer,
  offset: number,
  wants: WantsType,
  onEvent: OnEvent
): number {
  let start = 0;
  let newline = bytes.indexOf(NEWLINE);

  while (newline !== -1) {
    const event = newline > start ? wantedEvent(bytes, start, newline, wants) : null;
    if (event) onEvent(event, offset + start);
    start = newline + 1;
    newline = bytes.indexOf(NEWLINE, start);
  }

  return start;
}

/**
 * Every whole line from byte `from` on, read in chunks so memory stays flat
 * however big the month grows; only lines whose type is wanted are parsed, and
 * a line still being written waits for the next scan. Returns the byte after
 * the last whole line.
 */
export function scanMonth(
  month: BronzeMonth,
  from: number,
  wants: WantsType,
  onEvent: OnEvent
): number {
  const fd = openSync(month.file, "r");

  try {
    const size = fstatSync(fd).size;
    let carried = Buffer.alloc(0);
    let carriedFrom = from;
    let next = from;

    while (next < size) {
      const chunk = Buffer.alloc(Math.min(CHUNK_BYTES, size - next));
      const read = readSync(fd, chunk, 0, chunk.length, next);
      if (read === 0) break;
      next += read;
      const bytes = Buffer.concat([carried, chunk.subarray(0, read)]);
      const scanned = scanLines(bytes, carriedFrom, wants, onEvent);
      carried = bytes.subarray(scanned);
      carriedFrom += scanned;
    }

    return carriedFrom;
  } finally {
    closeSync(fd);
  }
}

/** The bytes just before `end`, hashed: unchanged means the month only grew since. */
export function monthFingerprint(month: BronzeMonth, end: number): string {
  const bytes = bytesOf(month.file, Math.max(0, end - FINGERPRINT_BYTES), end);

  return `${bytes.length}:${Bun.hash(bytes).toString(36)}`;
}
