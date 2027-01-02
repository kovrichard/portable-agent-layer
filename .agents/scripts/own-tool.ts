import {
  type SpawnSyncOptions,
  type SpawnSyncReturns,
  spawnSync,
} from "node:child_process";
import { resolve } from "node:path";

/**
 * Runs a tool from this checkout's node_modules, or returns null when it is not
 * installed. Never through bunx: without node_modules it runs whatever npm
 * package has the name, and biome, klint and stryker share theirs with others.
 */
export function runOwnTool(
  tool: string,
  args: string[],
  options: SpawnSyncOptions & { cwd?: string }
): SpawnSyncReturns<string | Buffer> | null {
  const folder = resolve(options.cwd ?? process.cwd(), "node_modules", ".bin");
  const binary = Bun.which(tool, { PATH: folder });

  return binary ? spawnSync(binary, args, options) : null;
}

export function exitWithoutTool(tool: string): never {
  process.stderr.write(`${tool} is not installed here: run bun install first\n`);
  process.exit(1);
}
