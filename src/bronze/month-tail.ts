import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import type { BronzeMonth, LoggedEvent } from "./events";

const NEWLINE = 0x0a;
const FINGERPRINT_BYTES = 4096;

export interface MonthTail {
  events: LoggedEvent[];
  /** The byte after the last whole line read: where the next read starts. */
  end: number;
}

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

function parsed(text: string): LoggedEvent[] {
  return text
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as LoggedEvent];
      } catch {
        return [];
      }
    });
}

/** The whole lines appended to a month since byte `from`; a line still being written waits for the next read. */
export function eventsOfMonthFrom(month: BronzeMonth, from: number): MonthTail {
  const bytes = bytesOf(month.file, from);
  const whole = bytes.lastIndexOf(NEWLINE) + 1;

  return {
    events: parsed(bytes.subarray(0, whole).toString("utf-8")),
    end: from + whole,
  };
}

/** The bytes just before `end`, hashed: unchanged means the month only grew since. */
export function monthFingerprint(month: BronzeMonth, end: number): string {
  const bytes = bytesOf(month.file, Math.max(0, end - FINGERPRINT_BYTES), end);

  return `${bytes.length}:${Bun.hash(bytes).toString(36)}`;
}
