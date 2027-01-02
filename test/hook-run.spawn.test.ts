import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";
import { trackedNames } from "./lib/tracked-files";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const HOOKS = resolve(import.meta.dir, "..", "src", "hooks");
let home: string;

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  mkdirSync(resolve(home, "memory"), { recursive: true });
});

function hookRuns(): Record<string, unknown>[] {
  const dir = resolve(home, "records", "bronze", "events");
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .flatMap((f) => readFileSync(resolve(dir, f), "utf-8").split("\n"))
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((e) => e.type === "hook_run");
}

function runHook(
  file: string,
  stdin: string,
  env: Record<string, string> = {}
): number | null {
  const result = Bun.spawnSync(["bun", resolve(HOOKS, file), "--agent=claude"], {
    stdin: new TextEncoder().encode(stdin),
    env: { ...process.env, PAL_HOME: home, PAL_AGENT: "claude", ...env },
  });

  return result.exitCode;
}

describe("a PAL hook run", () => {
  test("logs its hook, event, session, exit code and how long it took", () => {
    const payload = JSON.stringify({
      hook_event_name: "UserPromptSubmit",
      session_id: "s1",
      prompt: "hi",
    });
    expect(runHook("PromptTransformed.ts", payload)).toBe(0);

    const [run] = hookRuns();
    expect(run).toMatchObject({
      hook: "PromptTransformed",
      event: "UserPromptSubmit",
      session: "s1",
      exitCode: 0,
    });
    expect(run.durationMs as number).toBeGreaterThan(0);
  });

  test("a hook that exits before reading its input is still logged", () => {
    runHook("PromptTransformed.ts", "{}", { PAL_SPAWNED_INFERENCE: "1" });

    expect(hookRuns()).toEqual([
      expect.objectContaining({ hook: "PromptTransformed", event: null }),
    ]);
  });
});

describe("a hook that prints", () => {
  test("logs as many output chars as it wrote to the agent", () => {
    const payload = JSON.stringify({
      hook_event_name: "PreToolUse",
      session_id: "s1",
      tool_name: "Bash",
      tool_input: { command: `${"rm -r"}${"f /"}` },
    });
    const result = Bun.spawnSync(
      ["bun", resolve(HOOKS, "SecurityValidator.ts"), "--agent=claude"],
      {
        stdin: new TextEncoder().encode(payload),
        env: { ...process.env, PAL_HOME: home, PAL_AGENT: "claude" },
      }
    );
    const printed = result.stdout.toString();

    expect(printed.length).toBeGreaterThan(0);
    expect(hookRuns()[0]).toMatchObject({
      hook: "SecurityValidator",
      outputChars: printed.length,
      contextChars: JSON.parse(printed).reason.length,
    });
  });

  test("logs only the addition to a Copilot prompt it hands back", () => {
    mkdirSync(resolve(home, "memory", "state"), { recursive: true });
    writeFileSync(
      resolve(home, "memory", "state", "parked-prompt-context.json"),
      JSON.stringify({ s1: { context: "added", at: new Date().toISOString() } })
    );
    const payload = JSON.stringify({ sessionId: "s1", transformedPrompt: "my words" });
    runHook("PromptTransformed.ts", payload, { PAL_AGENT: "copilot" });

    expect(hookRuns()[0]).toMatchObject({
      outputChars: '{"modifiedTransformedPrompt":"my words\\n\\nadded"}'.length,
      contextChars: "\n\nadded".length,
    });
  });
});

describe("every hook entry point", () => {
  test("starts by recording its run", () => {
    const entries = trackedNames(HOOKS).filter((f) => f.endsWith(".ts"));
    const missing = entries.filter(
      (f) => !readFileSync(resolve(HOOKS, f), "utf-8").includes("recordHookRunOnExit();")
    );
    expect(missing).toEqual([]);
  });
});
