import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { sandboxEnv } from "../.agents/scripts/sandbox";
import { appendEvent } from "../src/bronze/events";
import { assets } from "../src/core/paths";
import { reload } from "../src/core/settings";
import { skillCheckEvents } from "../src/silver/skill-checks";
import { freshTestDir } from "./lib/test-home";

let sandbox: Record<string, string>;

beforeEach(() => {
  sandbox = sandboxEnv(freshTestDir(import.meta.file));

  for (const folder of Object.values(sandbox)) mkdirSync(folder, { recursive: true });
  process.env.PAL_HOME = sandbox.PAL_HOME;
  reload();
  const ts = new Date(Date.now() - 2 * 86_400_000).toISOString();
  appendEvent(
    "tool_call",
    { tool: "Skill", skill: "pages", skillHash: "h1", outcome: "ok" },
    { session: "s1", ts, content: { skillText: "# Pages" } }
  );
  appendEvent(
    "tool_call",
    { tool: "Bash", outcome: "ok" },
    { session: "s1", ts: new Date(Date.parse(ts) + 1000).toISOString(), content: {} }
  );
});

const WITH_A_MODEL = { PAL_ANTHROPIC_API_KEY: "test" };

const environment = (more: Record<string, string | undefined>) => ({
  ...process.env,
  ...sandbox,
  PAL_AGENT: "claude",
  ...more,
});

const ASKED = { skill: "pages", due: "new", outcome: "failed" };

describe("the process the stop hook starts", () => {
  const run = (more: Record<string, string | undefined>) =>
    Bun.spawnSync(
      [
        process.execPath,
        resolve(assets.hooks(), "handlers", "skill-check.ts"),
        "--run",
        "--agent=claude",
      ],
      { env: environment(more) }
    ).exitCode;

  test("records a finished use", () => {
    expect(run(WITH_A_MODEL)).toBe(0);
    expect(skillCheckEvents()).toMatchObject([ASKED]);
  }, 30_000);

  test("leaves every use for later while no model can be reached", () => {
    const noAgent = { PATH: resolve(sandbox.PAL_HOME, "empty"), Path: undefined };

    expect(run({ ...noAgent, PAL_ANTHROPIC_API_KEY: undefined })).toBe(0);
    expect(skillCheckEvents()).toEqual([]);
  }, 30_000);
});

/** Outside the suite's own guard, which keeps a stop from collecting, and so from checking. */
const ONE_STOP = `
  const { runStopHandlers } = await import(${JSON.stringify(resolve(assets.hooks(), "lib", "stop.ts"))});
  await runStopHandlers([{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }], { sessionId: "s2" });
  process.exit(0);
`;

test("a stop starts the check of the uses that are over", async () => {
  const stop = Bun.spawnSync([process.execPath, "-e", ONE_STOP], {
    cwd: dirname(assets.hooks()),
    env: environment({
      ...WITH_A_MODEL,
      PAL_TEST_SANDBOX: undefined,
      PAL_TELEMETRY_DISABLED: "1",
      XDG_DATA_HOME: resolve(sandbox.PAL_HOME, "data"),
    }),
  });
  expect(stop.exitCode).toBe(0);
  const giveUp = Date.now() + 20_000;

  while (skillCheckEvents().length === 0 && Date.now() < giveUp) await Bun.sleep(100);

  expect(skillCheckEvents()).toMatchObject([ASKED]);
}, 40_000);
