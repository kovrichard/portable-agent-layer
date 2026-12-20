import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { advise } from "../src/advisor/advise";
import { reload } from "../src/core/settings";
import { SPAWN_GUARD_ENV } from "../src/core/spawn-guard";
import { advisorChoice } from "../src/inference/advisor-model";
import { inference } from "../src/inference/inference";
import { prependPath, writeFakeBin } from "./fixtures/fake-bin";
import { restoreEnv, savedEnv } from "./lib/inference-dispatch-fixture";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const BASELINE = savedEnv();

// Replays what claude -p printed for an unknown --model on 2026-12-19, and
// answers normally for any other model, so a pass proves the pin reached argv.
const FAKE_CLAUDE = `
if (process.argv.includes("claude-bogus-9")) {
  console.error("Warning: Advisor disabled — base model 'claude-bogus-9' has no advisor rank in the model catalog.");
  console.error('[claude-code:unrecognized_model] {"model":"claude-bogus-9","query_source":"sdk"}');
  console.log(JSON.stringify({ type: "result", is_error: true, api_error_status: 404, api_error_type: "not_found_error", result: "There's an issue with the selected model (claude-bogus-9). It may not exist or you may not have access to it. Run --model to pick a different model." }));
  process.exit(1);
}
console.log(JSON.stringify({ type: "result", is_error: false, result: "advice", usage: {} }));
`;

let home = "";

function errorLines(): string[] {
  const log = readFileSync(resolve(home, "debug", "debug.log"), "utf-8");

  return log.split("\n").filter((line) => line.includes("ERROR inference"));
}

describe("an unknown advisor model id, end to end", () => {
  beforeEach(() => {
    restoreEnv(BASELINE);
    delete process.env.PAL_INFERENCE_DISABLED;
    home = freshTestDir(import.meta.file);
    process.env.PAL_HOME = home;
    process.env.PAL_AGENT = "claude";
    delete process.env.PAL_ANTHROPIC_API_KEY;
    delete process.env[SPAWN_GUARD_ENV.SENTINEL];
    delete process.env[SPAWN_GUARD_ENV.DEPTH];
    writeFakeBin(home, "claude", FAKE_CLAUDE);
    prependPath(home);
    writeFileSync(
      resolve(home, "settings.json"),
      JSON.stringify({ advisor: { claude: "claude-bogus-9" } })
    );
    reload();
  });

  test("says the id is unknown, names the setting, and logs one line saying so", async () => {
    const result = await advise({
      agent: "claude",
      choice: (agent) => advisorChoice(agent),
      lookup: () => ({
        found: {
          sessionId: "s-1",
          path: "/x",
          read: async () => [{ kind: "user", text: "x" }],
        },
      }),
      infer: inference,
    });

    expect(result).toEqual({
      error: expect.stringContaining('unknown model id "claude-bogus-9"'),
    });
    expect("error" in result && result.error).toContain("Fix advisor.claude");
    expect("error" in result && result.error).not.toContain("Advisor disabled");

    const [line, ...more] = errorLines();
    expect(more).toEqual([]);
    expect(line).toContain("caller=advisor sessionId=s-1 route=claude-spawn");
    expect(line).toContain(
      'model=claude-bogus-9 failed: unknown model id "claude-bogus-9"'
    );
  });
});
