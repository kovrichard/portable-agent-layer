import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

const REPO = resolve(import.meta.dir, "../..");
/** Stryker runs the tests in a gitignored copy inside the checkout, where a plain `git ls-files` lists nothing. */
const LIST_FROM_THE_TOP = ["git", "ls-files", "-z", "--full-name", ":/"];
let spawnSyncBeforeTheGuard: typeof Bun.spawnSync | undefined;
let tracked: string[] | undefined;

/** Called by test/setup.ts before the subprocess guard, so one `git ls-files` per test file stays allowed. */
export function keepGitForTrackedFileLists(): void {
  spawnSyncBeforeTheGuard = Bun.spawnSync;
}

function listTrackedFiles(): string[] {
  if (!spawnSyncBeforeTheGuard)
    throw new Error("test/setup.ts did not keep git for trackedFiles");
  const listed = spawnSyncBeforeTheGuard(LIST_FROM_THE_TOP, { cwd: REPO });
  if (!listed.success) throw new Error(`git ls-files failed: ${listed.stderr}`);

  return listed.stdout
    .toString()
    .split("\0")
    .filter(Boolean)
    .map((file) => resolve(REPO, file))
    .filter((file) => existsSync(file));
}

/** Absolute paths of the files git tracks under these repo folders, so build output and untracked files never count. */
export function trackedFiles(...dirs: string[]): string[] {
  tracked ??= listTrackedFiles();
  const roots = dirs.map((dir) => `${resolve(REPO, dir)}/`.replaceAll("\\", "/"));

  return tracked.filter((file) =>
    roots.some((root) => file.replaceAll("\\", "/").startsWith(root))
  );
}

/** Names of the tracked files directly inside one folder. */
export function trackedNames(dir: string): string[] {
  const folder = resolve(REPO, dir);

  return trackedFiles(dir)
    .filter((file) => dirname(file) === folder)
    .map((file) => file.slice(folder.length + 1));
}
