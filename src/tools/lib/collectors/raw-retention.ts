/**
 * PAL's copies of Claude Code transcripts older than retention.rawDays,
 * deleted once every collector that reads them has read them to the end, so
 * bronze already holds what it takes from them. Other files in the archive
 * are never read into bronze, so they stay.
 */

import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { appendEvent } from "../../../bronze/events";
import { transcriptBytes } from "../../../bronze/transcript-lines";
import {
  originalTimesOfCopies,
  transcriptArchive,
  whileNoCopyIsWritten,
} from "../../../bronze/transcript-preserve";
import { logError } from "../../../core/log";
import { retentionSettings } from "../../../core/settings";
import { readCursor, type SourceCursor } from "./cursors";

const DAY_MS = 24 * 60 * 60_000;
const RAW_READERS = ["claude", "claude-denials"] as const;
/** A gzip trailer holds the size modulo 4 GiB, so past this a copy's full size is unknown. */
const TRUSTED_SIZE_BYTES = 200 * 1024 ** 2;

export type RawPruneTrigger = "setting" | "command";

export interface RawCopy {
  key: string;
  path: string;
  bytes: number;
}

function readByEveryCollector(
  key: string,
  path: string,
  cursors: SourceCursor[]
): boolean {
  const size = transcriptBytes(path);

  return cursors.every((cursor) => Number(cursor[key] ?? 0) >= size);
}

interface Expiry {
  cutoff: number;
  cursors: SourceCursor[];
  /** The original's own time, so a copy's age is the session's, not when PAL copied it. */
  originalTimes: Map<string, number>;
}

function copyIfExpired(copiesDir: string, file: string, expiry: Expiry): RawCopy[] {
  const path = resolve(copiesDir, file);
  const key = file.slice(0, -".gz".length);
  const { mtimeMs, size } = statSync(path);
  const changedAt = expiry.originalTimes.get(key) ?? mtimeMs;
  if (changedAt > expiry.cutoff || size > TRUSTED_SIZE_BYTES) return [];

  return readByEveryCollector(key, path, expiry.cursors)
    ? [{ key, path, bytes: size }]
    : [];
}

export function expiredRawCopies(
  copiesDir: string,
  olderThanDays: number,
  now: number = Date.now()
): RawCopy[] {
  if (!existsSync(copiesDir)) return [];
  const expiry = {
    cutoff: now - olderThanDays * DAY_MS,
    cursors: RAW_READERS.map((reader) => readCursor(reader)),
    originalTimes: originalTimesOfCopies(),
  };

  return readdirSync(copiesDir, { recursive: true, encoding: "utf-8" })
    .map((file) => file.split(sep).join("/"))
    .filter((file) => file.endsWith(".jsonl.gz") && !file.startsWith(".staging/"))
    .flatMap((file) => copyIfExpired(copiesDir, file, expiry));
}

function deleteCopy(copy: RawCopy, olderThanDays: number, trigger: RawPruneTrigger) {
  let outcome = "deleted";

  try {
    rmSync(copy.path);
  } catch (err) {
    outcome = "failed";
    logError("raw-retention", err);
  }

  appendEvent(
    "prune",
    { store: "transcripts", outcome, bytes: copy.bytes, olderThanDays, trigger },
    { content: { path: copy.key } }
  );

  return outcome === "deleted";
}

/**
 * Deletes each expired, fully read copy and records it; returns the ones
 * deleted, or null while a copy is being written.
 */
export function pruneRawCopies(
  olderThanDays: number,
  trigger: RawPruneTrigger,
  copiesDir: string = transcriptArchive(),
  now: number = Date.now()
): Promise<RawCopy[] | null> {
  return whileNoCopyIsWritten(() =>
    expiredRawCopies(copiesDir, olderThanDays, now).filter((copy) =>
      deleteCopy(copy, olderThanDays, trigger)
    )
  );
}

/** With no retention.rawDays set, every copy stays. */
export async function pruneRawBySetting(): Promise<void> {
  const days = retentionSettings().rawDays;
  if (days) await pruneRawCopies(days, "setting");
}
