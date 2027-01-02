import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fingerprint, rewrittenBetween } from "../scripts/check-write";

const LAYOUT_FIXERS = [
  [
    "biome",
    "format",
    "--write",
    "--no-errors-on-unmatched",
    "--files-ignore-unknown=true",
  ],
  ["klint", "--hook", "--fix=safe"],
  ["klint", "--config", "test", "--hook", "--fix=safe"],
];

function gitFiles(cwd: string, args: string[]): string[] {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });

  return r.status === 0 ? r.stdout.split("\0").filter(Boolean) : [];
}

function changedFiles(cwd: string): string[] {
  return [
    ...gitFiles(cwd, [
      "diff",
      "HEAD",
      "--name-only",
      "--relative",
      "--diff-filter=d",
      "-z",
    ]),
    ...gitFiles(cwd, ["ls-files", "--others", "--exclude-standard", "-z"]),
  ];
}

/** Lays out the changed files and returns the ones it rewrote. */
export function fixLayout(cwd: string): string[] {
  const files = changedFiles(cwd);
  if (files.length === 0) return [];
  const absolute = files.map((file) => resolve(cwd, file));
  const before = fingerprint(absolute);

  for (const fixer of LAYOUT_FIXERS)
    spawnSync("bunx", [...fixer, ...files], { cwd, stdio: "ignore" });

  const rewritten = rewrittenBetween(absolute, before, fingerprint(absolute));

  return files.filter((file) => rewritten.includes(resolve(cwd, file)));
}
