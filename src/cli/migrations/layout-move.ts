import { existsSync } from "node:fs";
import { paths } from "../../core/paths";
import { type BackupReport, backupDataVerified } from "./data-backup";
import { sweepLateWrites } from "./late-write-sweep";
import type { MigrationResult, RunOptions } from "./migration";
import { dataBytes, type GuardSeams, moveGuardRefusal } from "./move-guards";
import { newestManifest, type PlannedMove } from "./move-manifest";
import { moveVerified, previewMoves, undoVerifiedMove } from "./verified-move";

export interface LayoutMoveOptions extends RunOptions {
  guardSeams?: Partial<GuardSeams>;
  backup?: () => BackupReport;
}

const megabytes = (bytes: number) => `${Math.ceil(bytes / 1_000_000)} MB`;

function backupStep(): string {
  return `Backing up ${megabytes(dataBytes())} of PAL data to ${paths.backups()} and checking every file in the copy; this can take a few minutes`;
}

/** Moves whose source is still there and whose target is not: the work left to do. */
export function movesLeft(moves: PlannedMove[]): PlannedMove[] {
  return moves.filter((move) => existsSync(move.from) && !existsSync(move.to));
}

function nothing(results: string[]): MigrationResult {
  return { migrated: 0, skipped: 0, results };
}

function refusal(results: string[], skipped: number): MigrationResult {
  return { migrated: 0, skipped, results };
}

const LISTED_FILES = 10;

function listedFiles(files: string[]): string[] {
  const more = files.length - LISTED_FILES;

  return [
    ...files.slice(0, LISTED_FILES).map((file) => `  ${file}`),
    ...(more > 0 ? [`  and ${more} more`] : []),
  ];
}

/** Names what failed the backup: the files that changed under it, or the tar error. */
function backupRefusal(backup: BackupReport): string[] {
  if (backup.differ.length > 0)
    return [
      `refused: ${backup.differ.length} file(s) changed while the backup was checked, so something is still writing to PAL's data:`,
      ...listedFiles(backup.differ),
      "Close every agent session, then run it again from a plain shell.",
    ];

  const reason = backup.reason ?? "failed";
  const said = backup.error ? `: ${backup.error}` : "";

  return [`refused: backup ${reason}${said}`];
}

/**
 * The owner-run move of recorded data: refuse while PAL is busy or the disk is
 * short, take a verified backup of every data folder, then rename with a hashed
 * manifest that rolls back on any mismatch.
 */
export function runLayoutMove(
  id: string,
  moves: PlannedMove[],
  dryRun: boolean,
  options: LayoutMoveOptions = {}
): MigrationResult {
  const left = movesLeft(moves);
  if (left.length === 0) return nothing(["nothing to move"]);

  if (dryRun)
    return { migrated: left.length, skipped: 0, results: [previewMoves(left).trim()] };

  const step = options.onStep ?? (() => {});
  step("Checking that PAL is idle and the disk has room");
  const guard = moveGuardRefusal(id, { force: options.force, seams: options.guardSeams });
  if (guard) return refusal([`refused: ${guard}`], left.length);

  step(backupStep());
  const backup = (options.backup ?? backupDataVerified)();
  if (!backup.ok) return refusal(backupRefusal(backup), left.length);

  step(`Moving ${left.length} path(s) and hash-checking every moved file`);
  const report = moveVerified(id, left);
  if (report.outcome !== "moved")
    return refusal(
      [`${report.outcome}: ${report.reason ?? ""}; backup ${backup.archive}`],
      left.length
    );

  return {
    migrated: left.length,
    skipped: 0,
    results: [
      `moved ${left.length} path(s), ${report.files} files, hashes checked; manifest ${report.manifest}; backup ${backup.archive}`,
    ],
  };
}

export function undoLayoutMove(id: string): MigrationResult {
  const report = undoVerifiedMove(id);
  if (report.outcome === "nothing-to-undo") return nothing(["nothing to undo"]);

  const differ =
    report.differ.length > 0 ? [`changed since: ${report.differ.join(", ")}`] : [];

  return {
    migrated: report.putBack,
    skipped: report.leftInPlace.length,
    results: [`put back ${report.putBack} path(s) from ${report.manifest}`, ...differ],
  };
}

/** Only a move that ran leaves a manifest; a home where both paths merely exist was never moved. */
function moveRan(id: string): boolean {
  return existsSync(paths.backups()) && newestManifest(id) !== null;
}

const targetExists = (move: PlannedMove) => existsSync(move.to);

/** Files that reappeared at an old path after the move, folded into the new one. */
export function sweepLayoutMove(
  id: string,
  moves: PlannedMove[],
  hasMoved: (move: PlannedMove) => boolean = targetExists
): MigrationResult {
  if (!moveRan(id)) return nothing([]);
  const done = moves.filter((move) => hasMoved(move) && existsSync(move.from));
  if (done.length === 0) return nothing([]);

  const report = sweepLateWrites(id, done);

  return {
    migrated: report.files,
    skipped: 0,
    results:
      report.files > 0
        ? [`swept ${report.files} late file(s), ${report.lines} line(s)`]
        : [],
  };
}
