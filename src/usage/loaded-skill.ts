/**
 * The skill a call or a slash command loaded, as its files stood at that moment:
 * a session often edits the very skill it just used, so later is too late.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { assets, palHome, platform } from "../core/paths";

const SKILL_NAME = /^[\w-]+(?::[\w-]+)?$/;
const MAX_FILES = 200;
const MAX_HASHED_BYTES = 256 * 1024;

export interface LoadedSkill {
  hash: string;
  text: string;
}

/** The user's own folder first, as the agent looks; a plugin's skill is named `plugin:skill`. */
function foldersFor(name: string, cwd: string): string[] {
  const [plugin, pluginSkill] = name.split(":");
  if (pluginSkill) return [resolve(assets.plugins(), plugin, "skills", pluginSkill)];

  return [
    resolve(platform.claudeDir(), "skills", name),
    resolve(palHome(), "skills", name),
    resolve(cwd, ".claude", "skills", name),
    resolve(cwd, ".agents", "skills", name),
  ];
}

const isOwnEntry = (name: string) => !name.startsWith(".") && name !== "node_modules";

function filesIn(dir: string): string[] {
  const files: string[] = [];
  const folders = [dir];

  for (let folder = folders.pop(); folder; folder = folders.pop()) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (!isOwnEntry(entry.name)) continue;
      const path = resolve(folder, entry.name);

      if (entry.isDirectory()) folders.push(path);
      else if (entry.isFile()) files.push(path);
    }

    if (files.length >= MAX_FILES) break;
  }

  return files.sort().slice(0, MAX_FILES);
}

function hashOf(dir: string): string {
  const hasher = new Bun.CryptoHasher("sha256");

  for (const file of filesIn(dir)) {
    const { size } = statSync(file);
    hasher.update(`${relative(dir, file).replaceAll("\\", "/")}\0${size}\0`);

    if (size <= MAX_HASHED_BYTES) hasher.update(readFileSync(file));
  }

  return hasher.digest("hex");
}

/** Null when no folder holds the name: a built-in command, or a skill only the agent has. */
export function loadedSkill(
  name: string | null,
  cwd: string = process.cwd()
): LoadedSkill | null {
  if (!name || !SKILL_NAME.test(name)) return null;
  const dir = foldersFor(name, cwd).find((d) => existsSync(resolve(d, "SKILL.md")));
  if (!dir) return null;

  return { hash: hashOf(dir), text: readFileSync(resolve(dir, "SKILL.md"), "utf-8") };
}
