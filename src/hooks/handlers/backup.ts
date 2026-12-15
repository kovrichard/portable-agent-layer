/**
 * Stop handler: automatic weekly backup.
 * Creates a zip of all gitignored personal files if the last backup
 * is older than 7 days, or if no backup exists yet, then keeps only as
 * many backups as retention.backups allows.
 */

import { readdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { exportZip, timestamp } from "../../core/export";
import { logDebug } from "../../core/log";
import { paths } from "../../core/paths";
import { retentionSettings } from "../../core/settings";
import { pruneBackups } from "../lib/backup-retention";

const BACKUP_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

async function backupIfDue(backupDir: string): Promise<void> {
  const existing = (await readdir(backupDir))
    .filter((f) => f.startsWith("pal-backup-") && f.endsWith(".zip"))
    .sort()
    .reverse();

  if (existing.length > 0) {
    const latestPath = resolve(backupDir, existing[0]);
    const latestMtime = (await stat(latestPath)).mtimeMs;
    if (Date.now() - latestMtime < BACKUP_INTERVAL_MS) {
      logDebug("backup", "Skipping — last backup is less than 7 days old");

      return;
    }
  }

  const outputPath = resolve(backupDir, `pal-backup-${timestamp()}.zip`);
  const count = exportZip(outputPath);

  if (count === 0) {
    logDebug("backup", "Nothing to back up");
  } else {
    logDebug("backup", `Backed up ${count} files → ${outputPath}`);
  }
}

/** With no retention.backups set, every backup stays. */
function pruneBackupsBySetting(backupDir: string): void {
  const keep = retentionSettings().backups;
  if (keep) pruneBackups(keep, "setting", backupDir);
}

export async function autoBackup(): Promise<void> {
  const backupDir = paths.backups();
  await backupIfDue(backupDir);
  pruneBackupsBySetting(backupDir);
}
