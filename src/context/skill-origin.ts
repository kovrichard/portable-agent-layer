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

function skillsIn(dir: string): string[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir).filter((name) => existsSync(resolve(dir, name, "SKILL.md")));
}

/** Logged uses still name them, as `plugin:skill`. */
const RETIRED_PLUGIN_SKILLS = ["dark-factory:po", "dark-factory:build-with-agents"];

/** PAL's own skills, and the skills of the plugin it used to ship. */
export function shippedSkillNames(): Set<string> {
  return new Set([...skillsIn(assets.skills()), ...RETIRED_PLUGIN_SKILLS]);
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
