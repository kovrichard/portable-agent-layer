/**
 * The backups beyond retention.backups, newest first within each kind. Only
 * the names PAL itself writes are matched; manifests, which undo reads, and
 * everything else in the folder stay.
 */

import { readdirSync, rmSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent } from "../../bronze/events";
import { logError } from "../../core/log";
import { paths } from "../../core/paths";

const BACKUP_KINDS = {
  weekly: /^pal-backup-\d{14}\.zip$/,
  migration: /^data-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.tar$/,
} as const;

type BackupKind = keyof typeof BACKUP_KINDS;
export type PruneTrigger = "setting" | "command";

export interface BackupFile {
  name: string;
  kind: BackupKind;
  bytes: number;
}

function kindOf(name: string): BackupKind | null {
  const kinds = Object.keys(BACKUP_KINDS) as BackupKind[];

  return kinds.find((kind) => BACKUP_KINDS[kind].test(name)) ?? null;
}

/** Every backup PAL wrote, newest first; the stamp in each name sorts by time. */
export function listBackups(dir: string = paths.backups()): BackupFile[] {
  return readdirSync(dir)
    .sort()
    .reverse()
    .flatMap((name) => {
      const kind = kindOf(name);

      return kind ? [{ name, kind, bytes: statSync(resolve(dir, name)).size }] : [];
    });
}

export function backupsBeyond(keep: number, dir: string = paths.backups()): BackupFile[] {
  const backups = listBackups(dir);
  const kinds = Object.keys(BACKUP_KINDS) as BackupKind[];

  return kinds.flatMap((kind) => backups.filter((b) => b.kind === kind).slice(keep));
}

function deleteBackup(
  dir: string,
  backup: BackupFile,
  keep: number,
  trigger: PruneTrigger
): boolean {
  let outcome = "deleted";

  try {
    rmSync(resolve(dir, backup.name));
  } catch (err) {
    outcome = "failed";
    logError("backup-retention", err);
  }

  appendEvent(
    "prune",
    { store: "backups", outcome, bytes: backup.bytes, keep, trigger },
    { content: { path: backup.name } }
  );

  return outcome === "deleted";
}

/** Deletes each backup beyond `keep` and records it; returns the ones deleted. */
export function pruneBackups(
  keep: number,
  trigger: PruneTrigger,
  dir: string = paths.backups()
): BackupFile[] {
  return backupsBeyond(keep, dir).filter((backup) =>
    deleteBackup(dir, backup, keep, trigger)
  );
}
