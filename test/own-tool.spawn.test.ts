import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, resolve } from "node:path";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

// biome and stryker share their names with unrelated npm packages, which bunx
// runs when the checkout has no node_modules. Every tool here is a fake script.

const SCRIPTS = resolve(import.meta.dir, "../.agents/scripts");
const CALLERS = [
  { script: "check-write.ts", args: [], tool: "biome", toolArgs: "check --write" },
  {
    script: "mutate-diff.ts",
    args: ["base"],
    tool: "stryker",
    toolArgs: "run --mutate src/core/a.ts:1-1",
  },
];

function put(dir: string, file: string, text: string, mode = 0o644): string {
  const path = resolve(dir, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, { mode });

  return path;
}

function git(cwd: string, ...args: string[]) {
  const identity = ["-c", "user.email=t@example.com", "-c", "user.name=t"];
  expect(spawnSync("git", [...identity, ...args], { cwd }).status).toBe(0);
}

/** A checkout without node_modules, one mutatable file ahead of `base`. */
function checkout(): string {
  const dir = freshTestDir(import.meta.file);
  put(dir, "tsconfig.json", "{}\n");
  put(dir, "test/a.test.ts", 'import "../src/core/a";\n');
  git(dir, "init", "-q");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "base");
  git(dir, "branch", "base");
  put(dir, "src/core/a.ts", "export const a = 1;\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "change");

  return dir;
}

function fakeTool(dir: string, path: string, exitCode: number): string {
  const calls = resolve(dir, `${path}.calls`);
  put(
    dir,
    path,
    `#!/bin/sh\necho "$* tests=$STRYKER_TEST_FILES" >> "${calls}"\nexit ${exitCode}\n`,
    0o755
  );

  return calls;
}

function run(cwd: string, script: string, args: string[]) {
  const PATH = `${resolve(cwd, "fakes")}${delimiter}${process.env.PATH}`;

  return spawnSync(process.execPath, [resolve(SCRIPTS, script), ...args], {
    cwd,
    env: { ...process.env, PATH },
    encoding: "utf-8",
  });
}

describe.skipIf(process.platform === "win32").each(CALLERS)(
  "$script",
  ({ script, args, tool, toolArgs }) => {
    test(`asks for bun install when ${tool} is not in the checkout, and starts nothing`, () => {
      const dir = checkout();
      const bunx = fakeTool(dir, "fakes/bunx", 0);
      const elsewhere = fakeTool(dir, `fakes/${tool}`, 0);

      const { status, stderr } = run(dir, script, args);

      expect([existsSync(bunx), existsSync(elsewhere)]).toEqual([false, false]);
      expect(stderr).toContain("run bun install first");
      expect(status).toBe(1);
    });

    test(`runs the checkout's own ${tool} and ends with its exit code`, () => {
      const dir = checkout();
      const bunx = fakeTool(dir, "fakes/bunx", 0);
      const own = fakeTool(dir, `node_modules/.bin/${tool}`, 7);

      const { status } = run(dir, script, args);

      expect(existsSync(bunx)).toBe(false);
      expect(readFileSync(own, "utf-8")).toStartWith(toolArgs);
      expect(status).toBe(7);
    });
  }
);

test.skipIf(process.platform === "win32")("stryker is told which tests to run", () => {
  const dir = checkout();
  const own = fakeTool(dir, "node_modules/.bin/stryker", 0);

  run(dir, "mutate-diff.ts", ["base"]);

  expect(readFileSync(own, "utf-8")).toContain("tests=[");
});
