import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  poCommand,
  poEffort,
  poModel,
  poUnattendedCommand,
} from "../assets/plugins/dark-factory/scripts/task.mjs";
import { FABLE_MODEL } from "../src/inference/models";
import { FACTORY_MODELS, PLUGIN_DIR, ROLE_TIERS } from "../src/tools/dark-factory/stamp";
import { trackedNames } from "./lib/tracked-files";

describe("the product owner's model", () => {
  test("no factory tier is Fable, so no role can run on it", () => {
    expect(Object.values(FACTORY_MODELS)).not.toContain(FABLE_MODEL);
  });

  test("the PO is on the large tier, at xhigh effort", () => {
    expect(ROLE_TIERS.po).toBe("large");
    expect(poModel()).toBe(FACTORY_MODELS.large);
    expect(poEffort()).toBe("xhigh");
  });

  test("no shipped role file names a Fable model", () => {
    const agents = resolve(PLUGIN_DIR, "agents");
    const fableRoles = trackedNames(agents).filter((file) =>
      readFileSync(resolve(agents, file), "utf8").includes(FABLE_MODEL)
    );
    expect(fableRoles).toEqual([]);
  });

  test("poEffort is undefined without a PO agent file", () => {
    expect(poEffort("/no/such/plugin")).toBeUndefined();
  });

  test("poModel is undefined for a plugin folder without a PO agent file", () => {
    expect(poModel("/no/such/plugin")).toBeUndefined();
  });

  test("the interactive PO session starts on the given model", () => {
    expect(
      poCommand({
        id: "t1",
        worktree: "/w/t1",
        settingsFile: null,
        pluginDir: "/p",
        model: "m1",
      })
    ).toBe(
      'cd /w/t1 && claude --model m1 --setting-sources local --plugin-dir /p "/dark-factory:build-with-agents t1"'
    );
  });

  test("the PO session starts at the given effort", () => {
    expect(
      poCommand({
        id: "t1",
        worktree: "/w/t1",
        settingsFile: null,
        pluginDir: "/p",
        model: "m1",
        effort: "xhigh",
      })
    ).toBe(
      'cd /w/t1 && claude --model m1 --effort xhigh --setting-sources local --plugin-dir /p "/dark-factory:build-with-agents t1"'
    );
  });

  test("the unattended PO session starts on the given model", () => {
    const command = poUnattendedCommand({
      id: "t1",
      worktree: "/w/t1",
      settingsFile: null,
      pluginDir: "/p",
      taskDir: "/h/tasks/t1",
      model: "m1",
    });
    expect(command.startsWith("cd /w/t1 && claude -p --model m1 --setting-sources")).toBe(
      true
    );
  });
});
