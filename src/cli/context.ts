import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type SkillOrigin,
  shippedSkillNames,
  skillOriginOf,
} from "../context/skill-origin";
import { assets, palHome, paths } from "../core/paths";
import { contextFootprintSince } from "../silver/context-footprint";
import { leaf } from "../tools/lib/command";
import {
  contextFootprint,
  type Listed,
  type Listing,
} from "../tools/lib/context/footprint";
import { footprintLines } from "../tools/lib/context/render";

const DAY_MS = 86_400_000;

function indexedSkills(): Listed[] {
  try {
    const file = resolve(paths.cache(), "skill-index.json");
    const index = JSON.parse(readFileSync(file, "utf-8")) as {
      skills?: Record<string, Listed>;
    };

    return Object.values(index.skills ?? {});
  } catch {
    return [];
  }
}

function frontmatterDescription(file: string): string {
  const match = /^description:\s*"?(.*?)"?\s*$/m.exec(readFileSync(file, "utf-8"));

  return match?.[1] ?? "";
}

function subagentsIn(dir: string): Listed[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({
      name: f.replace(/\.md$/, ""),
      description: frontmatterDescription(resolve(dir, f)),
    }));
}

function skillListings(): Listing[] {
  const skills = indexedSkills();
  const installed = new Set(skills.map((skill) => skill.name));
  const shipped = shippedSkillNames();
  const ofOrigin = (origin: SkillOrigin) =>
    skills.filter((skill) => skillOriginOf(skill.name, installed, shipped) === origin);

  return [
    { source: "Skill listing, PAL", listed: ofOrigin("pal"), noun: "skills" },
    { source: "Skill listing, personal", listed: ofOrigin("personal"), noun: "skills" },
  ];
}

function subagentListings(): Listing[] {
  return [
    {
      source: "Subagent listing, PAL",
      listed: subagentsIn(assets.agents()),
      noun: "subagents",
    },
    {
      source: "Subagent listing, personal",
      listed: subagentsIn(resolve(palHome(), "agents")),
      noun: "subagents",
    },
  ];
}

function printContext(days: number): undefined {
  const events = contextFootprintSince(new Date(Date.now() - days * DAY_MS));
  const footprint = contextFootprint(events, [...skillListings(), ...subagentListings()]);

  for (const line of footprintLines(footprint, days)) console.log(line);
}

export const contextCommand = leaf({
  summary: "What PAL adds to an agent's context per session, largest first",
  options: {
    days: {
      type: "string",
      value: "<n>",
      description: "How many days back to read (default 30)",
    },
  },
  run: ({ values }) => printContext(Number(values.days ?? 30) || 30),
});
