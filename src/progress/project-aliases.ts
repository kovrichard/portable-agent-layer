/**
 * A renamed project keeps its former names as aliases in its ISA.md, so every
 * line written under an old name still finds the project.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeDir } from "../bronze/bronze";
import { parse } from "../core/frontmatter";
import type { Bindings } from "../core/project-bindings";

interface AliasMeta {
  name?: string;
  aliases?: string[];
}

export const projectsDir = () => storeDir("project-history");

function aliasMetaOf(slug: string): AliasMeta | null {
  try {
    const file = resolve(projectsDir(), slug, "ISA.md");

    return parse<AliasMeta>(readFileSync(file, "utf-8")).meta ?? null;
  } catch {
    return null;
  }
}

/** Each former name to the project that now carries it. */
export function projectAliases(): Map<string, string> {
  const aliases = new Map<string, string>();
  const base = projectsDir();
  if (!existsSync(base)) return aliases;

  for (const slug of readdirSync(base)) {
    const meta = aliasMetaOf(slug);

    for (const alias of meta?.aliases ?? []) aliases.set(alias, meta?.name ?? slug);
  }

  return aliases;
}

/** The name a project goes by now, for any name it has had. */
export function canonicalProjectName(
  name: string,
  aliases: Map<string, string> = projectAliases()
): string {
  return aliases.get(name) ?? name;
}

/** A machine that has not seen the rename yet keeps the binding under the old name. */
export function boundUnderFormerName(
  aliases: string[] | undefined,
  bindings: Bindings
): string | undefined {
  const alias = aliases?.find((former) => former in bindings);

  return alias === undefined ? undefined : bindings[alias];
}
