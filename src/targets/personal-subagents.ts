import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { AGENT_NAMES, type AgentName } from "../core/agent-registry";
import { palHome } from "../core/paths";
import { agentFileName, renderAgentForPlatform } from "./agent-render";
import { nativeAgentsDir, shippedAgentNames } from "./shipped-agents";

/**
 * Store for user-authored subagents: ~/.pal/agents/<name>.md — one merged
 * multi-platform frontmatter file per subagent (same schema as assets/agents/).
 */
const palAgentsStore = () => resolve(palHome(), "agents");

/**
 * Each installed agent and the native agents directory a personal subagent is
 * written into. An agent counts as installed when its agents directory already
 * exists (mirrors linkPersonalSkill's per-agent gate).
 */
function personalSubagentTargets(): { agent: AgentName; dir: string }[] {
  return AGENT_NAMES.map((agent) => ({ agent, dir: nativeAgentsDir(agent) }));
}

/** List the user-authored subagents in ~/.pal/agents/. */
export function listPersonalSubagents(): string[] {
  if (!existsSync(palAgentsStore())) return [];

  return readdirSync(palAgentsStore())
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.replace(/\.md$/, ""))
    .sort();
}

/**
 * Install a personal subagent (~/.pal/agents/<name>.md) into every installed
 * agent by splitting its merged frontmatter per platform and writing the
 * result into that agent's native agents dir. Unlike personal skills (which are
 * symlinked), subagents are transformed-and-copied because each platform needs
 * its own frontmatter shape. Returns the agents it was installed into.
 */
export function installPersonalSubagent(name: string): string[] {
  const src = resolve(palAgentsStore(), `${name}.md`);
  if (!existsSync(src)) {
    throw new Error(`No subagent found at ${src}`);
  }

  return installSubagentText(name, readFileSync(src, "utf-8"));
}

/** Installs a subagent from its merged definition text, as installPersonalSubagent does from a file. */
export function installSubagentText(name: string, content: string): string[] {
  if (shippedAgentNames().has(name)) {
    throw new Error(
      `'${name}' is a shipped PAL subagent — choose another name (a reinstall would overwrite it).`
    );
  }

  const renders = subagentRenders(name, content);

  for (const { file, text } of renders) writeFileSync(file, text, "utf-8");

  return renders.map(({ agent }) => agent);
}

/** Each installed agent's file for `name` and the text the merged definition renders to there. */
function subagentRenders(name: string, content: string) {
  return personalSubagentTargets()
    .filter(({ dir }) => existsSync(dir))
    .map(({ agent, dir }) => ({
      agent,
      file: resolve(dir, agentFileName(name, agent)),
      text: renderForPersonalSubagent(content, agent),
    }));
}

/** True when every installed agent holds exactly what `content` renders to for it. */
export function subagentRendersMatch(name: string, content: string): boolean {
  return subagentRenders(name, content).every(
    ({ file, text }) => existsSync(file) && readFileSync(file, "utf-8") === text
  );
}

/** Removes the files installSubagentText wrote for `name`; returns the agents it removed it from. */
export function removeSubagentRenders(name: string): string[] {
  const files = personalSubagentTargets()
    .map(({ agent, dir }) => ({ agent, file: resolve(dir, agentFileName(name, agent)) }))
    .filter(({ file }) => existsSync(file));

  for (const { file } of files) rmSync(file, { force: true });

  return files.map(({ agent }) => agent);
}

function renderForPersonalSubagent(content: string, agent: AgentName): string {
  try {
    return renderAgentForPlatform(content, agent);
  } catch (e) {
    throw new Error(`Cannot build the ${agent} subagent: ${(e as Error).message}`);
  }
}
