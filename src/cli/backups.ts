import { paths } from "../core/paths";
import { retentionSettings } from "../core/settings";
import {
  type BackupFile,
  backupsBeyond,
  listBackups,
  pruneBackups,
} from "../hooks/lib/backup-retention";
import { group, leaf, UsageError } from "../tools/lib/command";
import { confirmedDeletion, positiveInteger, sizeLabel } from "./prune-prompt";

const total = (backups: BackupFile[]) => backups.reduce((sum, b) => sum + b.bytes, 0);

function printBackups(backups: BackupFile[]): void {
  for (const backup of backups) {
    console.log(
      `${backup.kind.padEnd(9)} ${sizeLabel(backup.bytes).padStart(9)}  ${backup.name}`
    );
  }
}

function keepFrom(flag: string | undefined): number {
  if (flag !== undefined) return positiveInteger(flag, "--keep");
  const keep = retentionSettings().backups;
  if (!keep)
    throw new UsageError(
      "No retention.backups set: pass --keep N, or set it with pal cli settings set retention.backups N"
    );

  return keep;
}

async function prune(values: {
  keep?: string;
  "dry-run"?: boolean;
  yes?: boolean;
}): Promise<void> {
  const keep = keepFrom(values.keep);
  const doomed = backupsBeyond(keep);
  if (doomed.length === 0)
    return void console.log(`Nothing beyond the newest ${keep} of each kind`);
  printBackups(doomed);

  if (values["dry-run"]) return;

  if (!(await confirmedDeletion(doomed.length, total(doomed), values.yes)))
    return void console.log("Nothing deleted");
  const deleted = pruneBackups(keep, "command");
  console.log(`Deleted ${deleted.length} backup(s), ${sizeLabel(total(deleted))}`);
}

export const backupsCommand = group({
  summary: "PAL's backups: the weekly zips and the migrations' data archives",
  details:
    "Backups live in ~/.pal/backups. Every one stays unless retention.backups is set; then the stop hook keeps that many of each kind, newest first. Manifests, which undo reads, are never deleted.",
  commands: {
    list: leaf({
      summary: "List every backup, newest first, with its size",
      run: () => {
        const backups = listBackups(paths.backups());
        printBackups(backups);
        console.log(`${backups.length} backup(s), ${sizeLabel(total(backups))}`);
      },
    }),
    prune: leaf({
      summary: "Delete the backups beyond the newest N of each kind; asks first",
      options: {
        keep: {
          type: "string",
          value: "N",
          description: "Keep this many of each kind (default: retention.backups)",
        },
        "dry-run": {
          type: "boolean",
          description: "Show what would be deleted, delete nothing",
        },
        yes: { type: "boolean", description: "Delete without asking" },
      },
      run: ({ values }) => prune(values),
    }),
  },
});
