import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { assets } from "../core/paths";

export type SkillOrigin = "pal" | "personal" | "other";

export const SKILL_ORIGINS: readonly SkillOrigin[] = ["pal", "personal", "other"];

export const SKILL_ORIGIN_LABELS: Record<SkillOrigin, string> = {
  pal: "PAL",
  personal: "personal",
  other: "other",
};

export function shippedSkillNames(): Set<string> {
  const dir = assets.skills();
  if (!existsSync(dir)) return new Set();

  return new Set(
    readdirSync(dir).filter((name) => existsSync(resolve(dir, name, "SKILL.md")))
  );
}

/** Installed skills are the ones in ~/.pal/skills; anything else came from a plugin or the agent. */
export function skillOriginOf(
  name: string,
  installed: ReadonlySet<string>,
  shipped: ReadonlySet<string>
): SkillOrigin {
  if (shipped.has(name)) return "pal";

  return installed.has(name) ? "personal" : "other";
}
