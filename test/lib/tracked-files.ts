import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { envForReadingTheRealRepository } from "./real-repository";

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
  const listed = spawnSyncBeforeTheGuard(LIST_FROM_THE_TOP, {
    cwd: REPO,
    env: envForReadingTheRealRepository(),
  });
  if (!listed.success) throw new Error(`git ls-files failed: ${listed.stderr}`);

  return listed.stdout
    .toString()
    .split("\0")
    .filter(Boolean)
    .map((file) => resolve(REPO, file))
    .filter((file) => existsSync(file));
}

function atLeastOne(files: string[], dir: string): string[] {
  if (files.length === 0)
    throw new Error(`no tracked file in ${dir}, so a scan of it would check nothing`);

  return files;
}

function filesUnder(dir: string): string[] {
  tracked ??= listTrackedFiles();
  const root = `${resolve(REPO, dir)}/`.replaceAll("\\", "/");

  return tracked.filter((file) => file.replaceAll("\\", "/").startsWith(root));
}

/** Absolute paths of the files git tracks under these repo folders, so build output and untracked files never count. */
export function trackedFiles(...dirs: string[]): string[] {
  return [...new Set(dirs.flatMap((dir) => atLeastOne(filesUnder(dir), dir)))];
}

/** Names of the tracked files directly inside one folder. */
export function trackedNames(dir: string): string[] {
  const folder = resolve(REPO, dir);

  const direct = filesUnder(dir).filter((file) => dirname(file) === folder);

  return atLeastOne(direct, dir).map((file) => file.slice(folder.length + 1));
}
