/**
 * Hands the environment honeytoken to the agent's shell. Claude Code runs the
 * file CLAUDE_ENV_FILE names before each Bash command; agents without it get no env decoy.
 */

import { appendFileSync } from "node:fs";
import { logQuietly } from "../../bronze/events";
import { ENV_DECOY_NAME, filelessHoneytoken } from "../../safety/honeytokens";

/** Appends the export once per session, never over a value the user's shell already set. */
export function exportEnvHoneytoken(env: NodeJS.ProcessEnv = process.env): void {
  logQuietly("honeytoken_env", () => {
    const file = env.CLAUDE_ENV_FILE;
    const token = filelessHoneytoken("env");
    if (!file || !token || env[ENV_DECOY_NAME] !== undefined) return;

    appendFileSync(file, `export ${ENV_DECOY_NAME}=${token.markers[0]}\n`);
  });
}
