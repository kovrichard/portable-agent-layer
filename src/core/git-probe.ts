/**
 * A quick read-only git call for hooks: its trimmed stdout, or null when git
 * fails or runs past the timeout.
 */

import { spawnSync } from "node:child_process";

const GIT_TIMEOUT_MS = 1000;

export type Git = (cwd: string, ...args: string[]) => string | null;

// A timeout kill while git status refreshes the index leaves a stale index.lock; read-only probes take no lock (#509).
export const gitOutput: Git = (cwd, ...args) => {
  const result = spawnSync("git", ["--no-optional-locks", "-C", cwd, ...args], {
    encoding: "utf-8",
    timeout: GIT_TIMEOUT_MS,
  });

  return result.status === 0 ? result.stdout.trim() : null;
};
