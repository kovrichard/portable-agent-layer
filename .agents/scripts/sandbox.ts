/**
 * Runs this checkout's pal CLI with its PAL home and every agent folder inside
 * one sandbox folder: `bun run sandbox <dir> -- cli init`.
 */

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { sandboxEnv } from "../../src/cli/install-guard";

const [dir, separator, ...args] = process.argv.slice(2);

if (!dir || separator !== "--" || args.length === 0) {
  process.stderr.write(
    "Usage: bun run sandbox <dir> -- <pal arguments, e.g. cli init>\n"
  );
  process.exit(2);
}

const cli = resolve(import.meta.dir, "..", "..", "src", "cli", "index.ts");
const run = spawnSync("bun", [cli, ...args], {
  stdio: "inherit",
  env: { ...process.env, ...sandboxEnv(dir) },
});
process.exit(run.status ?? 1);
