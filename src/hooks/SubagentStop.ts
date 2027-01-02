/**
 * Hook: Claude Code SubagentStop. Frees the slot the subagent held in an
 * unattended run. Silent, so it never keeps a subagent from finishing.
 */

import { isPalSpawnedInference } from "../core/spawn-guard";
import { subagentStopped } from "../safety/run-subagents";
import { recordHookRunOnExit } from "../usage/hook-run";
import { duplicatesCursorHooks } from "./lib/cursor-shadow";
import { readStdinJSON } from "./lib/stdin";

recordHookRunOnExit();

if (isPalSpawnedInference()) process.exit(0);

if (duplicatesCursorHooks()) process.exit(0);

try {
  subagentStopped(await readStdinJSON<Record<string, unknown>>(), process.cwd());
} catch {
  process.exit(0);
}
