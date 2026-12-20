/**
 * A PAL home moved to a sandbox does not move the agents' folders with it, so
 * init, install or uninstall run there would rewrite the user's real agent
 * configs and point them at the sandbox. They refuse instead, unless every
 * agent folder is redirected too or the user says the real ones are meant.
 */

import { homedir } from "node:os";
import { relative, resolve } from "node:path";
import { agentDirOverrides } from "../core/paths";

/** The PAL home and every agent folder inside one sandbox folder, laid out as in a real home. */
export function sandboxEnv(dir: string): Record<string, string> {
  const root = resolve(dir);
  const agentDirs = agentDirOverrides().map(({ env, realDir }) => [
    env,
    resolve(root, relative(homedir(), realDir)),
  ]);

  return { PAL_HOME: resolve(root, ".pal"), ...Object.fromEntries(agentDirs) };
}

export const INTO_REAL_AGENTS = "--into-real-agents";

function isSandboxedHome(env: NodeJS.ProcessEnv): boolean {
  return !!env.PAL_HOME && resolve(env.PAL_HOME) !== resolve(homedir(), ".pal");
}

/** The real agent folders a sandboxed PAL home would still write into. */
export function realAgentDirsAtRisk(env: NodeJS.ProcessEnv = process.env): string[] {
  if (!isSandboxedHome(env)) return [];

  return agentDirOverrides()
    .filter(({ env: name }) => !env[name])
    .map(({ realDir }) => realDir);
}

/** An update reinstalls what is already installed, so it keeps the agents it found. */
const reinstallingAfterUpdate = (env: NodeJS.ProcessEnv) => !!env.PAL_UPDATED_FROM;

/** The refusal to print, or null when the command may go on. */
export function sandboxRefusal(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env
): string | null {
  if (argv.includes(INTO_REAL_AGENTS) || reinstallingAfterUpdate(env)) return null;
  const atRisk = realAgentDirsAtRisk(env);
  if (atRisk.length === 0) return null;

  return [
    `PAL_HOME is ${env.PAL_HOME}, but these agent folders are still your real ones:`,
    ...atRisk.map((dir) => `  ${dir}`),
    "Writing them would point your real agents at this PAL home. For a sandbox, run",
    "  bun run sandbox <dir> -- cli init",
    `which moves every agent folder into <dir> too. If this PAL home is really yours, pass ${INTO_REAL_AGENTS}.`,
  ].join("\n");
}
