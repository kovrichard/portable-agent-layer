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
  type CopiedOriginal,
  copiedOriginals,
  transcriptArchive,
  whileNoCopyIsWritten,
} from "../../../bronze/transcript-preserve";
import { logError } from "../../../core/log";
import { retentionSettings } from "../../../core/settings";
import { readCursor, type SourceCursor } from "./cursors";

const DAY_MS = 24 * 60 * 60_000;
const RAW_READERS = ["claude", "claude-denials"] as const;
/** A gzip trailer holds the size modulo 4 GiB, so past this compressed size it is no proof. */
const TRUSTED_SIZE_BYTES = 200 * 1024 ** 2;

export type RawPruneTrigger = "setting" | "command";

export interface RawCopy {
  key: string;
  path: string;
  bytes: number;
}

interface Expiry {
  cutoff: number;
  cursors: SourceCursor[];
  /** From the preserve manifest: a copy's age is its session's, and its size exact. */
  originals: Map<string, CopiedOriginal>;
}

/** The manifest's size when it has one; else the gzip trailer, while it can be trusted. */
function inflatedSize(path: string, compressed: number, original?: CopiedOriginal) {
  if (original) return original.bytes;

  return compressed > TRUSTED_SIZE_BYTES ? null : transcriptBytes(path);
}

function copyIfExpired(copiesDir: string, file: string, expiry: Expiry): RawCopy[] {
  const path = resolve(copiesDir, file);
  const key = file.slice(0, -".gz".length);
  const original = expiry.originals.get(key);
  const { mtimeMs, size } = statSync(path);
  if ((original?.changedAt ?? mtimeMs) > expiry.cutoff) return [];
  const inflated = inflatedSize(path, size, original);
  const fullyRead =
    inflated !== null &&
    expiry.cursors.every((cursor) => Number(cursor[key] ?? 0) >= inflated);

  return fullyRead ? [{ key, path, bytes: size }] : [];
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
    originals: copiedOriginals(),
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
