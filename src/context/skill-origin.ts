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

/** An agent names a plugin's skill `plugin:skill`. */
function shippedPluginSkills(): string[] {
  const dir = assets.plugins();
  if (!existsSync(dir)) return [];

  return readdirSync(dir).flatMap((plugin) =>
    skillsIn(resolve(dir, plugin, "skills")).map((skill) => `${plugin}:${skill}`)
  );
}

/** PAL's own skills, and the skills of the plugins it ships. */
export function shippedSkillNames(): Set<string> {
  return new Set([...skillsIn(assets.skills()), ...shippedPluginSkills()]);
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
