/**
 * The work as a fresh reader gets it: a copy, so it cannot touch the original,
 * without what git ignores, credential files, and links that lead elsewhere.
 */

import { copyFileSync, lstatSync, mkdirSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { gitOutput } from "../core/git-probe";
import { guardSecrets } from "../incubator/shield";
import { checkFilePath } from "./security";

const MAX_FILE_BYTES = 5_000_000;
const MAX_TOTAL_BYTES = 200_000_000;

export interface ReaderCopy {
  files: number;
  /** Repository files changed since the run began, and the files named on top, as the reader finds them. */
  changed: string[];
}

const lines = (output: string | null): string[] =>
  (output ?? "").split("\0").filter(Boolean);

function changedSince(root: string, since: string): string[] {
  const committed = gitOutput(
    root,
    "log",
    `--since=${since}`,
    "--name-only",
    "--format=",
    "-z"
  );
  const uncommitted = gitOutput(root, "diff", "--name-only", "-z", "HEAD");
  const untracked = gitOutput(root, "ls-files", "-o", "--exclude-standard", "-z");

  return [...new Set([committed, uncommitted, untracked].flatMap(lines))];
}

const mayBeRead = (path: string): boolean =>
  !checkFilePath(path) && guardSecrets({ tool: "Read", filePath: path }) === null;

/** Null for what the reader does not get: a folder, a link, a big file or a secret. */
function sizeOf(path: string): number | null {
  const stat = lstatSync(path, { throwIfNoEntry: false });

  return stat?.isFile() && stat.size <= MAX_FILE_BYTES && mayBeRead(path)
    ? stat.size
    : null;
}

/** Why a file named for the reader cannot reach it, or null when all can. */
export function namedWorkProblem(cwd: string, work: string[]): string | null {
  const unreadable = work.filter((path) => sizeOf(resolve(cwd, path)) === null);

  return unreadable.length
    ? `--work takes a file of at most 5 MB that is no link and holds no credentials; the fresh reader cannot get ${unreadable.join(", ")}`
    : null;
}

function copier(target: string, maxTotal: number) {
  let total = 0;

  return (from: string, to: string): boolean => {
    const size = sizeOf(from);
    if (size === null || total + size > maxTotal) return false;
    total += size;
    mkdirSync(dirname(resolve(target, to)), { recursive: true });
    copyFileSync(from, resolve(target, to));

    return true;
  };
}

/** Copies what changed first, so a repository over the limit loses what the run did not touch. */
export function copyForReader(
  cwd: string,
  target: string,
  since: string,
  work: string[],
  maxTotal = MAX_TOTAL_BYTES
): ReaderCopy {
  const copy = copier(target, maxTotal);
  const named = work
    .map((path, i) => ({
      from: resolve(cwd, path),
      to: `named/${i + 1}-${basename(path)}`,
    }))
    .filter(({ from, to }) => copy(from, to))
    .map(({ to }) => to);
  const root = gitOutput(cwd, "rev-parse", "--show-toplevel");
  if (!root) return { files: named.length, changed: named };
  const changed = changedSince(root, since);
  const all = lines(gitOutput(root, "ls-files", "-co", "--exclude-standard", "-z"));
  const copied = new Set(
    [...new Set([...changed, ...all])].filter((path) => copy(resolve(root, path), path))
  );

  return {
    files: named.length + copied.size,
    changed: [...named, ...changed.filter((path) => copied.has(path))],
  };
}
