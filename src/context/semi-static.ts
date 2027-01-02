/**
 * Semi-static context source registry.
 *
 * One entry here = the only change needed to add a new source across all consumers:
 * CLAUDE.md @imports, opencode instructions[], Cursor .mdc, Copilot .instructions.md,
 * Antigravity plugin rules, and the session-stop digest writer.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { palHome, paths } from "../core/paths";
import { opinionsDigest } from "../opinions/adaptation-rules";

/** A single semi-static context source — built at session stop, loaded natively at session start. */
export interface SemiStaticSource {
  /** Absolute path used in @imports (CLAUDE.md), instructions[] (opencode), and digest writes. */
  readonly path: string;
  /** When true, session-stop handler writes build result to path. */
  readonly writesDigest: boolean;
  /** Returns current content — builds fresh when writesDigest is true, reads the file otherwise. */
  load(): string;
  /** Slug for the pal-${slug} rule/instruction files written for Cursor, Copilot and Antigravity. */
  readonly slug: string;
  /** Human-readable description for Cursor .mdc and Antigravity rule frontmatter. */
  readonly description: string;
}

/** Returns the Cursor rules filename for a source. */
export function cursorFilename(src: SemiStaticSource): string {
  return `pal-${src.slug}.mdc`;
}

/** Returns the Copilot instructions filename for a source. */
export function copilotFilename(src: SemiStaticSource): string {
  return `pal-${src.slug}.instructions.md`;
}

/** Returns the Antigravity plugin rule filename for a source. */
export function antigravityFilename(src: SemiStaticSource): string {
  return `pal-${src.slug}.md`;
}

/** An Antigravity rule file; a rule without a valid `trigger` is silently discarded. */
export function antigravityRule(description: string, content: string): string {
  return `---\ntrigger: always_on\ndescription: ${description}\n---\n\n${content}`;
}

export function readFileSafe(path: string): string {
  try {
    if (!existsSync(path)) return "";

    return readFileSync(path, "utf-8").trim();
  } catch {
    return "";
  }
}

function steeringRulesPath(): string {
  return resolve(palHome(), "docs", "STEERING_RULES.md");
}

export function loadSteeringRules(): string {
  return readFileSafe(steeringRulesPath());
}

export function opinionsDigestPath(): string {
  return resolve(paths.memory(), "relationship", "opinions-context.md");
}

/**
 * All semi-static context sources in load order.
 * Adding one entry here is the only change needed to extend coverage to all consumers.
 */
export function getSemiStaticSources(): SemiStaticSource[] {
  return [
    {
      path: opinionsDigestPath(),
      writesDigest: true,
      load: () => {
        try {
          return opinionsDigest();
        } catch {
          return "";
        }
      },
      slug: "opinions",
      description: "PAL opinions",
    },
    {
      path: steeringRulesPath(),
      writesDigest: false,
      load: loadSteeringRules,
      slug: "steering",
      description: "PAL steering rules",
    },
  ];
}
