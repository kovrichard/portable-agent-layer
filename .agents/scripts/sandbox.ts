/**
 * Runs this checkout's pal CLI with its PAL home and every agent folder inside
 * one sandbox folder: `bun run sandbox <dir> -- cli init`. PAL_HOME alone is
 * not a sandbox: it relocates the real PAL, still wired into the real agents.
 */

import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { relative, resolve } from "node:path";
import { agentDirOverrides } from "../../src/core/paths";

/** The PAL home, every agent folder and VS Code's settings (Linux, Windows) inside `dir`, laid out as in a real home. */
export function sandboxEnv(dir: string): Record<string, string> {
  const root = resolve(dir);
  const agentDirs = agentDirOverrides().map(({ env, realDir }) => [
    env,
    resolve(root, relative(homedir(), realDir)),
  ]);

  return {
    PAL_HOME: resolve(root, ".pal"),
    XDG_CONFIG_HOME: resolve(root, ".config"),
    APPDATA: resolve(root, "AppData", "Roaming"),
    ...Object.fromEntries(agentDirs),
  };
}

function runInSandbox(dir: string, args: string[]): number {
  const cli = resolve(import.meta.dir, "..", "..", "src", "cli", "index.ts");
  const run = spawnSync("bun", [cli, ...args], {
    stdio: "inherit",
    env: { ...process.env, ...sandboxEnv(dir) },
  });

  return run.status ?? 1;
}

if (import.meta.main) {
  const [dir, separator, ...args] = process.argv.slice(2);

  if (!dir || separator !== "--" || args.length === 0) {
    process.stderr.write(
      "Usage: bun run sandbox <dir> -- <pal arguments, e.g. cli init>\n"
    );
    process.exit(2);
  }

  process.exit(runInSandbox(dir, args));
}
