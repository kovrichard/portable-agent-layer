import { spawnSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { resolve } from "node:path";
import { fingerprint, rewrittenBetween } from "../scripts/check-write";
import { runOwnTool } from "../scripts/own-tool";

const LAYOUT_FIXERS: [string, ...string[]][] = [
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

/** A nested repository is listed as its folder, and a symlink may lead out of this one. */
function isRegularFile(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

function changedFiles(cwd: string): string[] {
  const listed = [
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

  return listed.filter((file) => isRegularFile(resolve(cwd, file)));
}

/** Lays out the changed files and returns the ones it rewrote. */
export function fixLayout(cwd: string): string[] {
  const files = changedFiles(cwd);
  if (files.length === 0) return [];
  const absolute = files.map((file) => resolve(cwd, file));
  const before = fingerprint(absolute);

  for (const [tool, ...args] of LAYOUT_FIXERS)
    runOwnTool(tool, [...args, ...files], { cwd, stdio: "ignore" });

  const rewritten = rewrittenBetween(absolute, before, fingerprint(absolute));

  return files.filter((file) => rewritten.includes(resolve(cwd, file)));
}
