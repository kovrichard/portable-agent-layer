/**
 * The skill a call or a slash command loaded, as its files stood at that moment:
 * a session often edits the very skill it just used, so later is too late.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { assets, palHome, platform } from "../core/paths";

const ENTRY = "SKILL.md";
const MAX_FILES = 200;
const MAX_HASHED_BYTES = 256 * 1024;

export interface LoadedSkill {
  hash: string;
  text: string;
  dir: string;
  /** Its other files, relative to `dir`. */
  files: string[];
}

const isSkillName = (name: string) => /^[\w-]+(?::[\w-]+)?$/.test(name);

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
      else if (entry.isFile()) files.push(relative(dir, path).replaceAll("\\", "/"));
    }

    if (files.length >= MAX_FILES) break;
  }

  return files.sort().slice(0, MAX_FILES);
}

function hashOf(dir: string, files: readonly string[]): string {
  const hasher = new Bun.CryptoHasher("sha256");

  for (const file of files) {
    const path = resolve(dir, file);
    const { size } = statSync(path);
    hasher.update(`${file}\0${size}\0`);

    if (size <= MAX_HASHED_BYTES) hasher.update(readFileSync(path));
  }

  return hasher.digest("hex");
}

/** Null when no folder holds the name: a built-in command, or a skill only the agent has. */
export function loadedSkill(
  name: string | null,
  cwd: string = process.cwd()
): LoadedSkill | null {
  if (!name || !isSkillName(name)) return null;
  const dir = foldersFor(name, cwd).find((d) => existsSync(resolve(d, ENTRY)));
  if (!dir) return null;
  const files = filesIn(dir);

  return {
    hash: hashOf(dir, files),
    text: readFileSync(resolve(dir, ENTRY), "utf-8"),
    dir,
    files: files.filter((file) => file !== ENTRY),
  };
}

/** What of a load goes to the content store, beside the call or the message that made it. */
export const storedSkill = (skill: LoadedSkill | null) =>
  skill ? { skillText: skill.text, skillDir: skill.dir, skillFiles: skill.files } : {};

/** The wanted files as they stood at the load; none when the skill changed since. */
export function filesAsLoaded(
  dir: string,
  hash: string | null,
  wanted: readonly string[]
): { name: string; text: string }[] {
  if (wanted.length === 0 || !existsSync(dir)) return [];
  const files = filesIn(dir);
  if (hashOf(dir, files) !== hash) return [];

  return files
    .filter((file) => wanted.includes(file))
    .map((name) => ({ name, text: readFileSync(resolve(dir, name), "utf-8") }));
}
