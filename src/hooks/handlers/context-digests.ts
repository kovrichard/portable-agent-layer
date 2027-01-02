/**
 * Handler: write pre-compiled context digest files for @import / instructions[].
 *
 * Runs at session stop so that CLAUDE.md can @import these files natively
 * at the next session start, keeping hook stdout small. It also runs after every
 * decision on a rule, or one moved to a project would still reach the others.
 *
 * Sources are defined in src/context/semi-static.ts — add one entry there
 * to extend coverage to all consumers (CLAUDE.md, opencode, Cursor, Copilot, Antigravity).
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  antigravityFilename,
  antigravityRule,
  copilotFilename,
  cursorFilename,
  getSemiStaticSources,
  type SemiStaticSource,
} from "../../context/semi-static";
import { ensureDir, platform } from "../../core/paths";

interface DigestFile {
  path: string;
  text: string;
}

function agentFiles(src: SemiStaticSource, content: string): DigestFile[] {
  const files = [
    {
      home: platform.cursorDir(),
      path: ["rules", cursorFilename(src)],
      text: `---\ndescription: ${src.description}\nalwaysApply: true\n---\n\n${content}`,
    },
    {
      home: platform.copilotDir(),
      path: ["instructions", copilotFilename(src)],
      text: `---\napplyTo: "**"\n---\n\n${content}`,
    },
    {
      home: platform.antigravityPluginDir(),
      path: ["rules", antigravityFilename(src)],
      text: antigravityRule(src.description, content),
    },
  ];

  return files
    .filter(({ home }) => existsSync(home))
    .map(({ home, path, text }) => ({ path: resolve(home, ...path), text }));
}

function digestFiles(src: SemiStaticSource): DigestFile[] {
  const content = src.load();
  if (!content) return [];
  const own = src.writesDigest ? [{ path: src.path, text: content }] : [];

  return [...own, ...agentFiles(src, content)];
}

function isUpToDate({ path, text }: DigestFile): boolean {
  try {
    return readFileSync(path, "utf-8") === text;
  } catch {
    return false;
  }
}

function write(file: DigestFile): boolean {
  try {
    ensureDir(dirname(file.path));
    writeFileSync(file.path, file.text, "utf-8");

    return true;
  } catch {
    return isUpToDate(file);
  }
}

/** Returns the files that could not be written and still hold older text. */
export function writeContextDigests(): string[] {
  return getSemiStaticSources()
    .flatMap(digestFiles)
    .filter((file) => !write(file))
    .map(({ path }) => path);
}
