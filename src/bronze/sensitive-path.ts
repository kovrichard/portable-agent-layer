/**
 * Paths whose contents the ledger notes the change of but never keeps.
 *
 * The floor is the shield's credential list, fixed in code: a denylist a user can
 * shrink is a suggestion, and settings may only add to this one. That direction
 * also makes a malformed user pattern harmless — the worst it can do is redact
 * something it did not need to.
 */

import { raw } from "../core/settings";
import { isSecretPath } from "../incubator/shield";

function userPatterns(): string[] {
  const configured = raw().ledger?.redactPaths;
  if (!Array.isArray(configured)) return [];

  return configured.filter(
    (pattern) => typeof pattern === "string" && pattern.length > 0
  );
}

function matchesUserPattern(path: string): boolean {
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

  return userPatterns().some((pattern) => {
    const glob = new Bun.Glob(pattern);

    return glob.match(path) || glob.match(name);
  });
}

/** Should this file's contents be withheld from the ledger? */
export function isSensitivePath(path: string): boolean {
  return isSecretPath(path) || matchesUserPattern(path);
}
