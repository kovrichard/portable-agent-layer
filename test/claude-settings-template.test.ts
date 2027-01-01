import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { loadSettingsTemplate } from "../src/targets/settings-merge";

const PKG = resolve(import.meta.dir, "..").replaceAll("\\", "/");
const TEMPLATE = resolve(PKG, "assets/templates/settings.claude.json");

describe("the Claude Code settings template", () => {
  const settings = loadSettingsTemplate(TEMPLATE, PKG) as {
    env?: Record<string, string>;
    enabledPlugins?: Record<string, boolean>;
    extraKnownMarketplaces?: Record<string, unknown>;
    hooks: Record<string, { matcher: string; hooks: { command: string }[] }[]>;
  };

  const eventsRunning = (hook: string) =>
    Object.keys(settings.hooks).filter((event) =>
      settings.hooks[event]?.some((entry) =>
        entry.hooks.some(({ command }) => command.includes(`/${hook}.ts`))
      )
    );

  test("sends a finished subagent to its own hook, never to the one that keeps an agent working", () => {
    expect(eventsRunning("SubagentStop")).toEqual(["SubagentStop"]);
    expect(eventsRunning("StopOrchestrator")).toEqual(["Stop"]);
  });

  test("keeps the run's refusals away from a subagent handing its report back", () => {
    const guarded = settings.hooks.PreToolUse?.filter((entry) =>
      entry.hooks.some(({ command }) => command.includes("SecurityValidator"))
    );
    const matchers = guarded?.map((entry) => new RegExp(`^(?:${entry.matcher})$`)) ?? [];
    const isGuarded = (tool: string) => matchers.some((matcher) => matcher.test(tool));

    expect(["Agent", "Task", "AskUserQuestion", "Bash", "Edit"].every(isGuarded)).toBe(
      true
    );
    expect(isGuarded("SubagentHandback")).toBe(false);
  });

  test("leaves the dark-factory home to the factory's own default", () => {
    expect(settings.env?.DARK_FACTORY_HOME).toBeUndefined();
  });

  test("registers the pal marketplace but leaves the unfinished dark-factory plugin off", () => {
    expect(settings.extraKnownMarketplaces?.pal).toBeDefined();
    expect(settings.enabledPlugins?.["dark-factory@pal"]).toBe(false);
  });

  test("turns on the status band, so a required data move shows on every machine", () => {
    expect(settings.enabledPlugins?.["pal-status@pal"]).toBe(true);
  });
});
