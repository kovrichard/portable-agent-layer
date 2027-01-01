import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { SPAWN_GUARD_ENV } from "../src/core/spawn-guard";
import { canReadFiles, inference } from "../src/inference/inference";
import { buildClaudeArgs, buildCodexArgs } from "../src/inference/inference-agents";
import { codexReplying, prependPath, writeFakeBin } from "./fixtures/fake-bin";
import { restoreEnv, savedEnv } from "./lib/inference-dispatch-fixture";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const BASELINE = savedEnv();
let home: string;
let work: string;

beforeEach(() => {
  restoreEnv(BASELINE);
  delete process.env.PAL_INFERENCE_DISABLED;
  delete process.env[SPAWN_GUARD_ENV.DEPTH];
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  work = resolve(home, "work");
  mkdirSync(work);
});

const read = () => inference({ user: "score it", readDir: work, timeout: 20_000 });

describe("reading a folder", () => {
  test("claude gets the read tools and no rule that would let them leave the folder", () => {
    const args = buildClaudeArgs({ user: "q", readDir: work });
    expect(args[args.indexOf("--tools") + 1]).toBe("Read,Grep,Glob");
    expect(args).not.toContain("--allowed-tools");
  });

  test("claude keeps its web rule to the web tools when it gets both", () => {
    const args = buildClaudeArgs({ user: "q", readDir: work, web: true });
    expect(args[args.indexOf("--tools") + 1]).toBe("WebSearch,WebFetch,Read,Grep,Glob");
    expect(args[args.indexOf("--allowed-tools") + 1]).toBe("WebSearch,WebFetch");
  });

  test("codex stays in its read-only sandbox", () => {
    const args = buildCodexArgs({ user: "q", readDir: work });
    expect(args[args.indexOf("--sandbox") + 1]).toBe("read-only");
  });

  test("claude runs in the folder", async () => {
    process.env.PAL_AGENT = "claude";
    writeFakeBin(
      home,
      "claude",
      `console.log(JSON.stringify({ type: "result", result: process.cwd() }));\n`
    );
    prependPath(home);
    expect(canReadFiles()).toBe(true);
    expect(realpathSync((await read()).output ?? "")).toBe(realpathSync(work));
  });

  test("codex runs in the folder", async () => {
    process.env.PAL_AGENT = "codex";
    writeFakeBin(home, "codex", codexReplying("process.cwd()"));
    prependPath(home);
    expect(realpathSync((await read()).output ?? "")).toBe(realpathSync(work));
  });

  test("an agent that cannot says so instead of answering without the files", async () => {
    process.env.PAL_AGENT = "opencode";
    writeFakeBin(home, "opencode", `console.log("from memory");\n`);
    prependPath(home);
    expect(canReadFiles()).toBe(false);
    expect(await read()).toEqual({
      success: false,
      error: "reading files is not available on opencode yet",
    });
  });
});
