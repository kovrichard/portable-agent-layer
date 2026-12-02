/**
 * Where the agents other than Claude Code keep their sessions on disk; only
 * their collectors read them, into bronze.
 */

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";

function filesUnder(dir: string, matches: (name: string) => boolean): string[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir, { recursive: true, encoding: "utf-8" })
    .filter((path) => matches(basename(path)))
    .map((path) => resolve(dir, path));
}

export function codexRollouts(codexDir: string): string[] {
  const isRollout = (name: string) =>
    name.startsWith("rollout-") && name.endsWith(".jsonl");

  return ["sessions", "archived_sessions"].flatMap((sub) =>
    filesUnder(resolve(codexDir, sub), isRollout)
  );
}

export function opencodeDatabase(): string {
  const dataHome = process.env.XDG_DATA_HOME || resolve(homedir(), ".local", "share");

  return resolve(dataHome, "opencode", "opencode.db");
}
