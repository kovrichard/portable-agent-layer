/**
 * Shuts every git that a test starts, at any depth, out of the repository the
 * tests live in. Git takes a conditional include from the environment, and the
 * included file does not parse, so in that repository git stops before it reads or
 * writes anything. Not covered: a push to this repository's path, because git drops
 * the setting for the receiving side, and `git config --file`. Nothing watches the
 * repository's files: other processes, such as a push or a new worktree, change them
 * during a run for good reasons.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** Its name is the message: git prints the path when it refuses. */
const UNPARSABLE_CONFIG = resolve(
  import.meta.dir,
  "tests-may-not-run-git-in-the-real-repository"
);

type GitSetting = readonly [key: string, value: string];

function gitDirAbove(from: string): string | null {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    const dotGit = resolve(dir, ".git");
    if (existsSync(dotGit)) {
      if (statSync(dotGit).isDirectory()) return dotGit;
      const pointer = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf-8"))?.[1];

      return pointer ? resolve(dir, pointer.trim()) : null;
    }

    if (dirname(dir) === dir) return null;
  }
}

/**
 * The git folder every worktree of this checkout shares, or null outside a git checkout.
 * Read from disk: this runs in the preload of every test file, where spawning git
 * left a worker spinning in Bun.spawnSync now and then.
 */
export function sharedGitDir(from: string): string | null {
  const gitDir = gitDirAbove(from);
  if (!gitDir) return null;
  const commondir = resolve(gitDir, "commondir");
  if (!existsSync(commondir)) return gitDir;

  return resolve(gitDir, readFileSync(commondir, "utf-8").trim());
}

/** Settings that make git refuse to work in this repository and in every worktree of it. */
export function refusedRepository(gitDir: string): GitSetting[] {
  const pattern = gitDir.replaceAll("\\", "/");

  return [pattern, `${pattern}/**`].map((dir) => [
    `includeIf.gitdir/i:${dir}.path`,
    UNPARSABLE_CONFIG,
  ]);
}

/** A commit, fetch or push otherwise starts `git maintenance run --auto`. */
const NO_HOUSEKEEPING: GitSetting = ["maintenance.auto", "false"];

export function gitSettingsAsEnv(settings: GitSetting[]): Record<string, string> {
  const numbered = settings.flatMap(([key, value], i) => [
    [`GIT_CONFIG_KEY_${i}`, key],
    [`GIT_CONFIG_VALUE_${i}`, value],
  ]);

  return { GIT_CONFIG_COUNT: String(settings.length), ...Object.fromEntries(numbered) };
}

export function refuseGitInTheRealRepository(): void {
  const gitDir = sharedGitDir(import.meta.dir);
  const refused = gitDir ? refusedRepository(gitDir) : [];
  Object.assign(process.env, gitSettingsAsEnv([NO_HOUSEKEEPING, ...refused]));
}

/** For one git call that only reads this checkout, while the test around it stays shut out. */
export const envForReadingTheRealRepository = () => ({
  ...process.env,
  ...gitSettingsAsEnv([NO_HOUSEKEEPING]),
});

/** Until the next test starts. For a test that only reads this checkout, such as the list of its tracked files. */
export function allowGitInTheRealRepository(): void {
  Object.assign(process.env, gitSettingsAsEnv([NO_HOUSEKEEPING]));
}
