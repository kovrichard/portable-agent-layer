import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { retentionSettings } from "../../core/settings";
import { listBackups } from "../../hooks/lib/backup-retention";
import { sizeLabel } from "../prune-prompt";
import { type Finding, warning } from "./finding";

const STORE_WARN_BYTES = 5 * 1024 ** 3;

/** Only a size the user has not already bounded is worth a warning. */
export function backupSizeFindings(home: string, warnAt = STORE_WARN_BYTES): Finding[] {
  const dir = resolve(home, "backups");
  if (retentionSettings().backups || !existsSync(dir)) return [];
  const bytes = listBackups(dir).reduce((sum, backup) => sum + backup.bytes, 0);
  if (bytes < warnAt) return [];

  return [
    warning(
      "storage.backups",
      `Backups take ${sizeLabel(bytes)} and none is ever deleted`,
      {
        say: "Prune once with pal cli backups prune --keep N; to keep N of each kind from now on, set retention.backups",
      }
    ),
  ];
}
