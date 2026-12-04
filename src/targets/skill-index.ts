import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compileRegexTrigger, isRegexTrigger } from "../context/skill-regex";
import { declaredTriggers } from "../context/skill-triggers";
import { blockScalarField } from "../core/frontmatter";
import { logError } from "../core/log";
import { paths } from "../core/paths";
import { writeJson } from "./json-file";
import { palSkillsDir } from "./skills";

interface SkillIndexEntry {
  name: string;
  description: string;
  triggers: string[];
}

interface SkillIndex {
  generated: string;
  totalSkills: number;
  skills: Record<string, SkillIndexEntry>;
}

/** A regex trigger that does not compile is left out of the index and logged. */
function compilesOrPhrase(skill: string, trigger: string): boolean {
  if (!isRegexTrigger(trigger)) return true;
  const compiled = compileRegexTrigger(trigger);
  if ("error" in compiled)
    logError("skill-index:regex", `${skill} ${trigger}: ${compiled.error}`);

  return "regex" in compiled;
}

/**
 * Generate skill-index.json from installed skills in ~/.pal/skills/.
 * Called during install after skills are symlinked.
 */
export function generateSkillIndex(): number {
  if (!existsSync(palSkillsDir())) return 0;

  const index: SkillIndex = {
    generated: new Date().toISOString(),
    totalSkills: 0,
    skills: {},
  };

  for (const name of readdirSync(palSkillsDir())) {
    const skillMd = resolve(palSkillsDir(), name, "SKILL.md");
    if (!existsSync(skillMd)) continue;

    try {
      const content = readFileSync(skillMd, "utf-8");
      const fmMatch = new RegExp(/^---\n([\s\S]*?)\n---/).exec(content);
      if (!fmMatch) continue;

      const fm = fmMatch[1];
      const nameMatch = new RegExp(/^name:\s*(.+)$/m).exec(fm);
      const descMatch = new RegExp(/^description:\s*"?(.+?)"?\s*$/m).exec(fm);

      if (!nameMatch) continue;

      const skillName = nameMatch[1].trim();
      const description =
        blockScalarField(fm, "description") ?? descMatch?.[1]?.trim() ?? "";

      const declared = declaredTriggers(fm).filter((t) => compilesOrPhrase(skillName, t));

      index.skills[skillName] = {
        name: skillName,
        description,
        triggers: declared.length > 0 ? declared : [skillName],
      };
      index.totalSkills++;
    } catch {
      /* skip unreadable skills */
    }
  }

  writeJson(resolve(paths.cache(), "skill-index.json"), index);

  return index.totalSkills;
}
