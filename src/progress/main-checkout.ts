import { existsSync, readFileSync, statSync } from "node:fs";
import { delimiter, dirname, relative, resolve } from "node:path";

const LINKED_WORKTREE = /^gitdir:\s*(.+)[\\/]\.git[\\/]worktrees[\\/][^\\/]+\s*$/;

/** The main checkout a linked worktree belongs to, read from its `.git` file; the path itself otherwise. */
/** Folders the search never climbs into, as git reads `GIT_CEILING_DIRECTORIES`. */
function ceilingsIn(env: NodeJS.ProcessEnv): Set<string> {
  return new Set(
    (env.GIT_CEILING_DIRECTORIES ?? "")
      .split(delimiter)
      .filter(Boolean)
      .map((dir) => resolve(dir))
  );
}

export function mainCheckoutOf(
  cwd: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const ceilings = ceilingsIn(env);
  let dir = resolve(cwd);

  for (;;) {
    const dotGit = resolve(dir, ".git");

    if (existsSync(dotGit)) {
      if (statSync(dotGit).isDirectory()) return resolve(cwd);
      const main = LINKED_WORKTREE.exec(readFileSync(dotGit, "utf-8").trim())?.[1];

      return main ? resolve(main, relative(dir, resolve(cwd))) : resolve(cwd);
    }

    const parent = dirname(dir);
    if (parent === dir || ceilings.has(parent)) return resolve(cwd);
    dir = parent;
  }
}
