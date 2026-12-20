import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SPAWN_GUARD_ENV } from "../src/core/spawn-guard";
import { inference } from "../src/inference/inference";
import type { InferenceOptions } from "../src/inference/inference-types";
import { claudeReplying, prependPath, writeFakeBin } from "./fixtures/fake-bin";
import { restoreEnv, savedEnv } from "./lib/inference-dispatch-fixture";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const BASELINE = savedEnv();
let home = "";

function errorLines(): string[] {
  const log = resolve(home, "debug", "debug.log");
  if (!existsSync(log)) return [];

  return readFileSync(log, "utf-8")
    .split("\n")
    .filter((line) => line.includes(" ERROR "));
}

beforeEach(() => {
  restoreEnv(BASELINE);
  delete process.env.PAL_INFERENCE_DISABLED;
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  process.env.PAL_AGENT = "claude";
  delete process.env.PAL_ANTHROPIC_API_KEY;
  delete process.env[SPAWN_GUARD_ENV.SENTINEL];
  delete process.env[SPAWN_GUARD_ENV.DEPTH];
  prependPath(home);
});

const SCHEMA = { type: "object", properties: { x: { type: "string" } }, required: ["x"] };

describe("a failed inference leaves exactly one ERROR line that says why", () => {
  test.each<[string, string, Partial<InferenceOptions>, string]>([
    [
      "a non-zero exit",
      `console.error("rate limited"); process.exit(1);`,
      {},
      "failed: rate limited",
    ],
    ["empty output", "", {}, "failed: claude exited 0 with no output"],
    [
      "a timeout",
      "await Bun.sleep(5000);",
      { timeout: 300 },
      "failed: claude timed out after 300ms",
    ],
    [
      "a reply that misses its schema",
      claudeReplying(`'{"y":1}'`),
      { jsonSchema: SCHEMA },
      "failed: the reply does not match the schema",
    ],
  ])("%s", async (_kind, fake, opts, reason) => {
    writeFakeBin(home, "claude", fake);
    const result = await inference({
      user: "q",
      caller: "rating",
      timeout: 5000,
      ...opts,
    });

    expect(result.success).toBe(false);
    const [line, ...more] = errorLines();
    expect(more).toEqual([]);
    expect(line).toContain(
      "ERROR inference: caller=rating sessionId=- route=claude-spawn"
    );
    expect(line).toContain(reason);
  });

  test("the spawn guard's refusal is by design and leaves no ERROR line", async () => {
    writeFakeBin(home, "claude", claudeReplying(`"hi"`));
    process.env[SPAWN_GUARD_ENV.DEPTH] = String(SPAWN_GUARD_ENV.MAX_DEPTH);
    const result = await inference({ user: "q", timeout: 5000 });

    expect(result).toMatchObject({
      success: false,
      error: expect.stringContaining("nested"),
    });
    expect(errorLines()).toEqual([]);
  });
});
