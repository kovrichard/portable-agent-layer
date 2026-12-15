/**
 * The backups beyond the user's retention window, newest first within each
 * kind. Only the names PAL itself writes are matched; manifests, which undo
 * reads, and everything else in the folder stay.
 */

import { readdirSync, rmSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent } from "../../bronze/events";
import { logError } from "../../core/log";
import { paths } from "../../core/paths";
import { retentionSettings } from "../../core/settings";

const BACKUP_KINDS = {
  weekly: /^pal-backup-\d{14}\.zip$/,
  migration: /^data-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.tar$/,
} as const;

type BackupKind = keyof typeof BACKUP_KINDS;
export type PruneTrigger = "setting" | "command";
/** How many of each kind to keep; a kind left out keeps every one. */
export type BackupWindow = Partial<Record<BackupKind, number>>;

export interface BackupFile {
  name: string;
  kind: BackupKind;
  bytes: number;
}

const KINDS = Object.keys(BACKUP_KINDS) as BackupKind[];

function kindOf(name: string): BackupKind | null {
  return KINDS.find((kind) => BACKUP_KINDS[kind].test(name)) ?? null;
}

function sizeOf(path: string): number | null {
  try {
    return statSync(path).size;
  } catch {
    return null;
  }
}

/** Every backup PAL wrote, newest first; the stamp in each name sorts by time. */
export function listBackups(dir: string = paths.backups()): BackupFile[] {
  return readdirSync(dir)
    .sort()
    .reverse()
    .flatMap((name) => {
      const kind = kindOf(name);
      const bytes = kind ? sizeOf(resolve(dir, name)) : null;

      return kind && bytes !== null ? [{ name, kind, bytes }] : [];
    });
}

export function backupsBeyond(
  window: BackupWindow,
  dir: string = paths.backups()
): BackupFile[] {
  const backups = listBackups(dir);

  return KINDS.filter((kind) => window[kind] !== undefined).flatMap((kind) =>
    backups.filter((b) => b.kind === kind).slice(window[kind])
  );
}

const vanished = (err: unknown) => (err as NodeJS.ErrnoException)?.code === "ENOENT";

/** False when another run deleted it first; that run recorded the deletion. */
function deleteBackup(
  dir: string,
  backup: BackupFile,
  window: BackupWindow,
  trigger: PruneTrigger
): boolean {
  let outcome = "deleted";

  try {
    rmSync(resolve(dir, backup.name));
  } catch (err) {
    if (vanished(err)) return false;
    outcome = "failed";
    logError("backup-retention", err);
  }

  appendEvent(
    "prune",
    {
      store: "backups",
      outcome,
      bytes: backup.bytes,
      keep: window[backup.kind],
      trigger,
    },
    { content: { path: backup.name } }
  );

  return outcome === "deleted";
}

export function windowFromSettings(): BackupWindow {
  const { weeklyBackups, migrationBackups } = retentionSettings();

  return { weekly: weeklyBackups, migration: migrationBackups };
}

/** Deletes these backups and records each; returns the ones deleted. */
export function deleteBackups(
  doomed: BackupFile[],
  window: BackupWindow,
  trigger: PruneTrigger,
  dir: string = paths.backups()
): BackupFile[] {
  return doomed.filter((backup) => deleteBackup(dir, backup, window, trigger));
}

export function pruneBackups(
  window: BackupWindow,
  trigger: PruneTrigger,
  dir: string = paths.backups()
): BackupFile[] {
  return deleteBackups(backupsBeyond(window, dir), window, trigger, dir);
}
