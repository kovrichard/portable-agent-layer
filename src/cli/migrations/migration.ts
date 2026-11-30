import { readdirSync, rmdirSync } from "node:fs";

export interface MigrationResult {
  migrated: number;
  skipped: number;
  results: string[];
}

export interface RunOptions {
  force?: boolean;
  onStep?: (step: string) => void;
}

export interface Migration {
  id: string;
  description: string;
  check(): { pending: boolean; detail?: string };
  run(dryRun?: boolean, options?: RunOptions): MigrationResult;
  /** Moves its sources rather than copying them, so there is nothing left to delete. */
  movesSources?: true;
  /** Moves recorded data: install never runs it; the owner names it to `pal cli migrate`. */
  requiresOwner?: true;
  undo?(): MigrationResult;
  /** Folds files that reappeared at old paths after the migration ran; safe on every install. */
  sweep?(): MigrationResult;
}

export function discardEmptyFolder(dir: string): void {
  try {
    if (readdirSync(dir).length === 0) rmdirSync(dir);
  } catch {
    /* left in place — never worth failing a migration over */
  }
}
