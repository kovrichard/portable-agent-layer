import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { allEventsSince } from "../bronze/events";
import { assets, palHome, paths } from "../core/paths";
import { leaf } from "../tools/lib/command";
import { contextFootprint, type Listed } from "../tools/lib/context/footprint";
import { footprintLines } from "../tools/lib/context/render";

const DAY_MS = 86_400_000;

function indexedSkills(): Listed[] {
  const file = resolve(paths.cache(), "skill-index.json");
  if (!existsSync(file)) return [];

  try {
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

function printContext(days: number): undefined {
  const events = allEventsSince(new Date(Date.now() - days * DAY_MS));
  const subagents = [
    ...subagentsIn(assets.agents()),
    ...subagentsIn(resolve(palHome(), "agents")),
  ];
  const footprint = contextFootprint(events, indexedSkills(), subagents);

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
