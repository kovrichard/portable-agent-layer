import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { writeContextDigests } from "../src/hooks/handlers/context-digests";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const ROOT = testHome(import.meta.file);
const GEMINI_DIR = resolve(ROOT, ".gemini");
const PLUGIN_DIR = resolve(GEMINI_DIR, "config", "plugins", "pal");
const AGENT_DIR_VARS = {
  PAL_HOME: resolve(ROOT, "home"),
  PAL_CURSOR_DIR: resolve(ROOT, ".cursor"),
  PAL_COPILOT_DIR: resolve(ROOT, ".copilot"),
  PAL_GEMINI_DIR: GEMINI_DIR,
};

beforeEach(() => {
  removeOnceReleased(ROOT);
  mkdirSync(resolve(ROOT, "home", "docs"), { recursive: true });
  writeFileSync(
    resolve(ROOT, "home", "docs", "STEERING_RULES.md"),
    "# Steer carefully\n"
  );
  Object.assign(process.env, AGENT_DIR_VARS);
});

test("a file that cannot be written is returned and does not stop the files after it", () => {
  const blocked = resolve(AGENT_DIR_VARS.PAL_CURSOR_DIR, "rules", "pal-steering.mdc");
  mkdirSync(blocked, { recursive: true });
  mkdirSync(AGENT_DIR_VARS.PAL_COPILOT_DIR, { recursive: true });
  mkdirSync(PLUGIN_DIR, { recursive: true });

  expect(writeContextDigests()).toEqual([blocked]);

  const copilot = ["instructions", "pal-steering.instructions.md"];
  expect(existsSync(resolve(AGENT_DIR_VARS.PAL_COPILOT_DIR, ...copilot))).toBe(true);
  expect(existsSync(resolve(PLUGIN_DIR, "rules", "pal-steering.md"))).toBe(true);
});

test("an agent whose rules folder cannot be created has its file returned", () => {
  mkdirSync(AGENT_DIR_VARS.PAL_CURSOR_DIR, { recursive: true });
  writeFileSync(resolve(AGENT_DIR_VARS.PAL_CURSOR_DIR, "rules"), "a file");

  expect(writeContextDigests()).toEqual([
    resolve(AGENT_DIR_VARS.PAL_CURSOR_DIR, "rules", "pal-steering.mdc"),
  ]);
});

describe("writeContextDigests for Antigravity", () => {
  test("writes each source as an always-on rule in the PAL plugin", () => {
    mkdirSync(PLUGIN_DIR, { recursive: true });

    writeContextDigests();

    const rule = readFileSync(resolve(PLUGIN_DIR, "rules", "pal-steering.md"), "utf-8");
    expect(rule).toBe(
      "---\ntrigger: always_on\ndescription: PAL steering rules\n---\n\n# Steer carefully"
    );
  });

  test("creates nothing when the PAL plugin is not installed", () => {
    writeContextDigests();

    expect(existsSync(GEMINI_DIR)).toBe(false);
  });
});
