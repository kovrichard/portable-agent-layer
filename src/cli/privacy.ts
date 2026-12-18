/**
 * pal cli privacy check — finds personal names in files bound for a shared
 * repository: yours, your teammates' and the people PAL knows. It starts in
 * shadow: it reports and logs, and blocks only with --enforce.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent } from "../bronze/events";
import { gitOutput } from "../core/git-probe";
import { palHome } from "../core/paths";
import { identity } from "../core/settings";
import { loadKnownEntities } from "../knowledge/entity-cards";
import { nameTerms, type PrivacyHit, privacyHits } from "../safety/private-names";
import { readTeamConfig } from "../team/config";
import { memberNames } from "../team/member-names";
import { leaf } from "../tools/lib/command";

const ALLOW_FILE = ".privacy-allow";
const LARGEST_FILE = 1_000_000;
const INSTALL_DEFAULT_NAME = "User";

export interface PrivacyDeps {
  names: () => string[];
  files: (cwd: string) => string[];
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

/** Everyone whose name must stay out of a shared repository, read from this machine. */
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

/** Third-party code kept in the repository: not ours to rename. */
const isVendored = (file: string) => file.split("/").includes("vendor");

const trackedFiles = (cwd: string) =>
  (gitOutput(cwd, "ls-files") ?? "")
    .split("\n")
    .filter((file) => file && !isVendored(file));

function textOf(file: string): string | null {
  if (!existsSync(file)) return null;
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > LARGEST_FILE) return null;
  const text = readFileSync(file, "utf-8");

  return text.includes("\0") ? null : text;
}

function allowedContexts(cwd: string): string[] {
  const file = resolve(cwd, ALLOW_FILE);
  if (!existsSync(file)) return [];

  return readFileSync(file, "utf-8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

export function privacyCheckWith(deps: PrivacyDeps) {
  return leaf({
    summary:
      "Find personal names in files bound for a shared repository; blocks only with --enforce",
    details:
      "Names come from this machine: your PAL name, your git name and email, your teammates and the people in the knowledge store. Each part of four letters or more counts, accents and case set aside, in prose and in identifiers. A line of .privacy-allow names a context that may hold one, such as a repository URL. Without files it checks every tracked file.",
    args: "[file...]",
    options: { enforce: { type: "boolean", description: "Exit 1 when a name is found" } },
    run: ({ values, positionals }) => {
      const cwd = process.cwd();
      const terms = nameTerms(deps.names());
      const allowed = allowedContexts(cwd);
      const files = positionals.length > 0 ? positionals : deps.files(cwd);
      const found = files.flatMap((file) => {
        const text = textOf(resolve(cwd, file));

        return text
          ? privacyHits(text, terms, allowed).map((hit) => ({ file, ...hit }))
          : [];
      });
      report(found, values.enforce === true);
      appendEvent("privacy_check", {
        files: files.length,
        hits: found.length,
        enforced: values.enforce === true,
      });

      if (values.enforce && found.length > 0) process.exitCode = 1;
    },
  });
}

function report(found: (PrivacyHit & { file: string })[], enforced: boolean): void {
  for (const { file, line, term } of found) console.error(`${file}:${line}: ${term}`);

  if (found.length === 0) return;

  console.error(
    enforced
      ? `${found.length} personal name(s) found; take them out or allow the context in ${ALLOW_FILE}`
      : `Shadow: ${found.length} personal name(s) found; nothing blocked (--enforce blocks)`
  );
}

export const privacyCheckLeaf = privacyCheckWith({
  names: () => knownPersonalNames(process.cwd()),
  files: trackedFiles,
});
