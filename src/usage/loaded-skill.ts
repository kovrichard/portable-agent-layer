/**
 * The skill a call or a slash command loaded, as its files stood at that moment:
 * a session often edits the very skill it just used, so later is too late.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { logDebug } from "../core/log";
import { palHome, platform } from "../core/paths";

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

/** A plugin's skill is named `plugin:skill`, and only the agent knows its folder. */
const isSkillName = (name: string) => /^[\w-]+$/.test(name);

/** The user's own folder first, as the agent looks. */
const foldersFor = (name: string, cwd: string): string[] => [
  resolve(platform.claudeDir(), "skills", name),
  resolve(palHome(), "skills", name),
  resolve(cwd, ".claude", "skills", name),
  resolve(cwd, ".agents", "skills", name),
];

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

/** `otherwise` when a file cannot be read: the event around the skill matters more than its text. */
function ifReadable<T>(dir: string, otherwise: T, read: () => T): T {
  try {
    return read();
  } catch (err) {
    logDebug("loaded-skill", `Cannot read ${dir}: ${err}`);

    return otherwise;
  }
}

/** Null when no folder holds the name, as for a built-in command, or PAL may not read all of it. */
export function loadedSkill(
  name: string | null,
  cwd: string = process.cwd()
): LoadedSkill | null {
  if (!name || !isSkillName(name)) return null;
  const dir = foldersFor(name, cwd).find((d) => existsSync(resolve(d, ENTRY)));
  if (!dir) return null;

  return ifReadable(dir, null, () => {
    const files = filesIn(dir);

    return {
      hash: hashOf(dir, files),
      text: readFileSync(resolve(dir, ENTRY), "utf-8"),
      dir,
      files: files.filter((file) => file !== ENTRY),
    };
  });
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

  return ifReadable(dir, [], () => {
    const files = filesIn(dir);
    if (hashOf(dir, files) !== hash) return [];

    return files
      .filter((file) => wanted.includes(file))
      .map((name) => ({ name, text: readFileSync(resolve(dir, name), "utf-8") }));
  });
}
