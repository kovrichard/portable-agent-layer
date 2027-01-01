/**
 * Which subagent types cannot edit files, so one may share the checkout: the
 * built-in ones by name, any other by the tools its own definition lists. Only
 * Claude Code's definitions are read; an unknown type counts as one that edits.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { splitFrontmatter } from "../core/frontmatter";
import { platform } from "../core/paths";

const BUILT_IN = new Set(["Explore", "Plan", "claude-code-guide"]);
const EDITS = /^(?:\*$|(?:Write|Edit|MultiEdit|NotebookEdit)\b)/;
const TOOLS_FIELD = /^tools:(.*(?:\n[ \t]+.*)*)$/m;

function definitionOf(type: string, cwd: string): string {
  if (!/^[\w-]+$/.test(type)) return "";
  const file = [resolve(cwd, ".claude"), platform.claudeDir()]
    .map((dir) => resolve(dir, "agents", `${type}.md`))
    .find((path) => existsSync(path));

  return file ? readFileSync(file, "utf-8") : "";
}

function listedTools(definition: string): string[] {
  const frontmatter = splitFrontmatter(definition)?.frontmatter ?? "";
  const listed = TOOLS_FIELD.exec(frontmatter)?.[1] ?? "";

  return listed
    .split(/[\s,]+/)
    .map((tool) => tool.replace(/^["'[]+|["'\]]+$/g, ""))
    .filter((tool) => tool && tool !== "-");
}

export function isReadOnlyAgent(type: string | undefined, cwd: string): boolean {
  if (!type) return false;

  if (BUILT_IN.has(type)) return true;
  const tools = listedTools(definitionOf(type, cwd));

  return tools.length > 0 && !tools.some((tool) => EDITS.test(tool));
}
