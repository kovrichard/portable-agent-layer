import { beforeEach, expect, test } from "bun:test";
import { resolve } from "node:path";
import { appendEvent } from "../src/bronze/events";
import { assets } from "../src/core/paths";
import { reload } from "../src/core/settings";
import { skillCheckEvents } from "../src/silver/skill-checks";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const TWO_DAYS_AGO = new Date(Date.now() - 2 * 86_400_000).toISOString();

test("the process the stop hook starts records a finished use", () => {
  appendEvent(
    "tool_call",
    { tool: "Skill", skill: "pages", skillHash: "h1", outcome: "ok" },
    { session: "s1", ts: TWO_DAYS_AGO, content: { skillText: "# Pages" } }
  );
  const script = resolve(assets.hooks(), "handlers", "skill-check.ts");
  const ran = Bun.spawnSync(["bun", script, "--run", "--agent=claude"], {
    env: { ...process.env, PAL_ANTHROPIC_API_KEY: "test", PAL_INFERENCE_DISABLED: "1" },
  });

  expect(ran.exitCode).toBe(0);
  expect(skillCheckEvents()).toMatchObject([
    { skill: "pages", due: "new", outcome: "failed" },
  ]);
}, 30_000);
