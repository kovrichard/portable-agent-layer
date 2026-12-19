/**
 * pal cli privacy check — finds personal names in files, folders and
 * repositories before they are shared: yours, your teammates', the people PAL
 * knows and any names you configure. It reports and logs, and blocks only
 * with --enforce.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { appendEvent } from "../bronze/events";
import { gitOutput } from "../core/git-probe";
import { palHome } from "../core/paths";
import { identity, raw as readSettings } from "../core/settings";
import { loadKnownEntities } from "../knowledge/entity-cards";
import { nameTerms, type PrivacyHit, privacyHits } from "../safety/private-names";
import { readTeamConfig } from "../team/config";
import { memberNames } from "../team/member-names";
import { leaf, UsageError } from "../tools/lib/command";

const ALLOW_FILE = ".privacy-allow";
const LARGEST_FILE = 1_000_000;
const MOST_FILES = 20_000;
const INSTALL_DEFAULT_NAME = "User";
/** Folders a plain walk never enters: tooling, dependencies, third-party code. */
const SKIPPED_FOLDERS = new Set([".git", "node_modules", "vendor"]);

export interface PrivacyDeps {
  /** The names PAL knows on this machine. */
  builtInNames: (cwd: string) => string[];
  /** A folder's tracked files, relative to it, or null outside a git repository. */
  tracked: (dir: string) => string[] | null;
}

function frontmatterNames(
  entity: ReturnType<typeof loadKnownEntities>[number]
): string[] {
  const { title, aliases } = entity.frontmatter as { title?: unknown; aliases?: unknown };
  const list = Array.isArray(aliases) ? aliases : [];

  return [title, ...list].filter((name): name is string => typeof name === "string");
}

function teammates(): string[] {
  const config = readTeamConfig(palHome());

  return config ? [...memberNames(palHome(), config.team).values()] : [];
}

function knownPersonalNames(cwd: string): string[] {
  const principal = identity().principal.name;
  const people = loadKnownEntities().filter((e) => e.domain === "People");

  return [
    principal === INSTALL_DEFAULT_NAME ? "" : principal,
    gitOutput(cwd, "config", "user.name") ?? "",
    gitOutput(cwd, "config", "user.email") ?? "",
    ...teammates(),
    ...people.flatMap(frontmatterNames),
  ].filter(Boolean);
}

/** The configured names, with the built-in ones unless privacy.builtInNames is off. */
function namesToFind(deps: PrivacyDeps, cwd: string): string[] {
  const { names = [], builtInNames = true } = readSettings().privacy ?? {};

  return [...names, ...(builtInNames ? deps.builtInNames(cwd) : [])];
}

/** Every file under a folder outside git, skipping tooling, dependencies and vendored code. */
function walk(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory())
      return SKIPPED_FOLDERS.has(entry.name) ? [] : walk(resolve(dir, entry.name), base);

    return entry.isFile() ? [relative(base, resolve(dir, entry.name))] : [];
  });
}

const isVendored = (file: string) => file.split(/[\\/]/).includes("vendor");

interface Target {
  /** The folder holding the files, where .privacy-allow is read. */
  root: string;
  /** Files relative to the root. */
  files: string[];
}

function targetOf(path: string, deps: PrivacyDeps): Target {
  if (!existsSync(path)) throw new UsageError(`No such file or folder: ${path}`);

  if (!statSync(path).isDirectory()) return { root: process.cwd(), files: [path] };

  const files = (deps.tracked(path) ?? walk(path)).filter((file) => !isVendored(file));

  return { root: path, files };
}

function textOf(file: string): string | null {
  if (!existsSync(file)) return null;
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > LARGEST_FILE) return null;
  const text = readFileSync(file, "utf-8");

  return text.includes("\0") ? null : text;
}

function allowedContexts(root: string): string[] {
  const file = resolve(root, ALLOW_FILE);
  if (!existsSync(file)) return [];

  return readFileSync(file, "utf-8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

type Found = PrivacyHit & { file: string };

function hitsIn(target: Target, terms: ReadonlySet<string>): Found[] {
  const allowed = allowedContexts(target.root);

  return target.files.flatMap((file) => {
    const text = textOf(resolve(target.root, file));
    const shown = relative(process.cwd(), resolve(target.root, file)) || file;

    return text
      ? privacyHits(text, terms, allowed).map((hit) => ({ file: shown, ...hit }))
      : [];
  });
}

function report(found: Found[], enforced: boolean): void {
  for (const { file, line, term } of found) console.error(`${file}:${line}: ${term}`);

  if (found.length === 0) return;

  console.error(
    enforced
      ? `${found.length} personal name(s) found; take them out or allow the context in ${ALLOW_FILE}`
      : `Shadow: ${found.length} personal name(s) found; nothing blocked (--enforce blocks)`
  );
}

export function privacyCheckWith(deps: PrivacyDeps) {
  return leaf({
    summary:
      "Find personal names in files, folders or repositories; blocks only with --enforce",
    details:
      "A folder in a git repository is checked by its tracked files; any other folder by every file, skipping .git, node_modules and vendor. Without a path it checks the repository here. Names: privacy.names in settings, plus, unless privacy.builtInNames is off, your PAL name, your git name and email, your teammates and the people in the knowledge store. Each part of four letters or more counts, accents and case set aside, in prose and in identifiers. A line of .privacy-allow in the checked folder names a context that may hold one, such as a repository URL.",
    args: "[path...]",
    options: {
      enforce: { type: "boolean", description: "Exit 1 when a name is found" },
      "max-files": {
        type: "string",
        value: "<n>",
        description: `Refuse a folder with more files than this (default ${MOST_FILES})`,
      },
    },
    run: ({ values, positionals }) => {
      const cwd = process.cwd();
      const most = Number(values["max-files"] ?? MOST_FILES);
      if (!Number.isInteger(most) || most < 1)
        throw new UsageError("--max-files takes a whole number");
      const targets = (positionals.length > 0 ? positionals : [cwd]).map((path) =>
        targetOf(resolve(cwd, path), deps)
      );
      const files = targets.reduce((sum, t) => sum + t.files.length, 0);

      if (files > most)
        throw new UsageError(
          `${files} files to check, over --max-files ${most}; narrow the path`
        );

      const terms = nameTerms(namesToFind(deps, cwd));
      const found = targets.flatMap((target) => hitsIn(target, terms));
      const enforced = values.enforce === true;
      report(found, enforced);
      appendEvent("privacy_check", { files, hits: found.length, enforced });

      if (enforced && found.length > 0) process.exitCode = 1;
    },
  });
}

const trackedIn = (dir: string): string[] | null => {
  const listed = gitOutput(dir, "ls-files");

  return listed === null ? null : listed.split("\n").filter(Boolean);
};

export const privacyCheckLeaf = privacyCheckWith({
  builtInNames: knownPersonalNames,
  tracked: trackedIn,
});
