import { existsSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../../bronze/bronze";
import { retentionSettings } from "../../core/settings";
import { listBackups, windowFromSettings } from "../../hooks/lib/backup-retention";
import { sizeLabel } from "../prune-prompt";
import { type Finding, warning } from "./finding";

const STORE_WARN_BYTES = 5 * 1024 ** 3;

/** Only a size the user has not already bounded is worth a warning. */
export function backupSizeFindings(home: string, warnAt = STORE_WARN_BYTES): Finding[] {
  const dir = resolve(home, "backups");
  if (!existsSync(dir)) return [];
  const window = windowFromSettings();
  const bytes = listBackups(dir)
    .filter((backup) => window[backup.kind] === undefined)
    .reduce((sum, backup) => sum + backup.bytes, 0);
  if (bytes < warnAt) return [];

  return [
    warning("storage.backups", `Backups no window bounds take ${sizeLabel(bytes)}`, {
      say: "Prune once with pal cli backups prune --weekly N --migration N; to keep that many from now on, set retention.weeklyBackups and retention.migrationBackups",
    }),
  ];
}

function bytesUnder(dir: string): number {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .reduce(
      (sum, entry) => sum + statSync(resolve(entry.parentPath, entry.name)).size,
      0
    );
}

export function rawSizeFindings(home: string, warnAt = STORE_WARN_BYTES): Finding[] {
  const dir = storeLocation("transcripts", home);
  if (retentionSettings().rawDays || !existsSync(dir)) return [];
  const bytes = bytesUnder(dir);
  if (bytes < warnAt) return [];

  return [
    warning(
      "storage.raw",
      `Transcript copies take ${sizeLabel(bytes)} and are kept for good`,
      {
        say: "That is the default, so nothing is lost. To free space, prune once with pal cli content prune --older-than DAYS; to keep DAYS from now on, set retention.rawDays",
      }
    ),
  ];
}
