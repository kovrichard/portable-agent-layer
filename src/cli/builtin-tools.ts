/**
 * PAL's own agent tools, surfaced as `pal cli <verb>`.
 *
 * Instruction text names the verb rather than `bun ~/.pal/tools/<tool>.ts`, so
 * no shell has to expand a tilde — which cmd.exe never does and PowerShell
 * passes through literally — and a tool can move without breaking every doc
 * that calls it.
 */

import { command as interaction } from "../tools/agent/interaction";
import { command as project } from "../tools/agent/project";
import type { Command } from "../tools/lib/command";

export const builtinTools: Record<string, Command> = {
  interaction,
  project,
};

export const builtinToolVerbs = Object.keys(builtinTools).sort();
