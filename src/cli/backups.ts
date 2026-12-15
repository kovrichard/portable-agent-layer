import { paths } from "../core/paths";
import {
  type BackupFile,
  type BackupWindow,
  backupsBeyond,
  deleteBackups,
  listBackups,
  windowFromSettings,
} from "../hooks/lib/backup-retention";
import { group, leaf, UsageError } from "../tools/lib/command";
import {
  confirmedDeletion,
  positiveInteger,
  sizeLabel,
  wholeNumber,
} from "./prune-prompt";

const total = (backups: BackupFile[]) => backups.reduce((sum, b) => sum + b.bytes, 0);

function printBackups(backups: BackupFile[]): void {
  for (const backup of backups) {
    console.log(
      `${backup.kind.padEnd(9)} ${sizeLabel(backup.bytes).padStart(9)}  ${backup.name}`
    );
  }
}

interface PruneFlags {
  weekly?: string;
  migration?: string;
  "dry-run"?: boolean;
  yes?: boolean;
}

/** A flag overrides its kind's setting; a kind with neither keeps every backup. */
function windowFrom(flags: PruneFlags): BackupWindow {
  const set = windowFromSettings();
  const window: BackupWindow = {
    weekly:
      flags.weekly === undefined ? set.weekly : positiveInteger(flags.weekly, "--weekly"),
    migration:
      flags.migration === undefined
        ? set.migration
        : wholeNumber(flags.migration, "--migration"),
  };
  if (window.weekly === undefined && window.migration === undefined)
    throw new UsageError(
      "Nothing to prune by: pass --weekly N or --migration N, or set retention.weeklyBackups or retention.migrationBackups"
    );

  return window;
}

async function prune(flags: PruneFlags): Promise<void> {
  const window = windowFrom(flags);
  const doomed = backupsBeyond(window);
  if (doomed.length === 0) return void console.log("Nothing beyond the window");
  printBackups(doomed);

  if (flags["dry-run"]) return;

  if (!(await confirmedDeletion(doomed.length, total(doomed), flags.yes)))
    return void console.log("Nothing deleted");
  const deleted = deleteBackups(doomed, window, "command");
  console.log(`Deleted ${deleted.length} backup(s), ${sizeLabel(total(deleted))}`);
}

export const backupsCommand = group({
  summary: "PAL's backups: the weekly zips and the migrations' data archives",
  details:
    "Backups live in ~/.pal/backups. Every one stays unless retention.weeklyBackups or retention.migrationBackups is set; then the stop hook keeps that many of the kind, newest first. Manifests, which undo reads, are never deleted.",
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
      summary: "Delete the backups beyond the newest N of a kind; asks first",
      options: {
        weekly: {
          type: "string",
          value: "N",
          description: "Keep this many weekly zips (default: retention.weeklyBackups)",
        },
        migration: {
          type: "string",
          value: "N",
          description:
            "Keep this many migration data archives, 0 for none (default: retention.migrationBackups)",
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
