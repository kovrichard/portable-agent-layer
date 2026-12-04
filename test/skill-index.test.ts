import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as log from "../src/core/log";
import { generateSkillIndex } from "../src/targets/skill-index";
import { linkPersonalSkill } from "../src/targets/skills";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const HOME = testHome(import.meta.file);
const AGENT_DIRS = {
  PAL_CLAUDE_DIR: resolve(HOME, ".claude"),
  PAL_CURSOR_DIR: resolve(HOME, ".cursor"),
  PAL_COPILOT_DIR: resolve(HOME, ".copilot"),
  PAL_CODEX_DIR: resolve(HOME, ".codex"),
  PAL_GEMINI_DIR: resolve(HOME, ".gemini"),
  PAL_AGENTS_DIR: resolve(HOME, ".agents"),
};

function writeSkill(name: string, frontmatter: string | null, body = "text") {
  const dir = resolve(HOME, "skills", name);
  mkdirSync(dir, { recursive: true });
  const content = frontmatter === null ? body : `---\n${frontmatter}\n---\n${body}`;
  writeFileSync(resolve(dir, "SKILL.md"), content);

  return dir;
}

function readIndex() {
  return JSON.parse(readFileSync(resolve(HOME, "cache", "skill-index.json"), "utf-8"));
}

beforeEach(() => {
  removeOnceReleased(HOME);
  mkdirSync(HOME, { recursive: true });
  process.env.PAL_HOME = HOME;

  for (const [key, value] of Object.entries(AGENT_DIRS)) {
    process.env[key] = value;
  }
});

describe("generateSkillIndex", () => {
  test("returns 0 and writes nothing when there is no skills directory", () => {
    expect(generateSkillIndex()).toBe(0);
    expect(existsSync(resolve(HOME, "cache", "skill-index.json"))).toBe(false);
  });

  test("indexes a skill by its frontmatter name and description", () => {
    writeSkill("alpha", "name: alpha\ndescription: Does a thing.");

    expect(generateSkillIndex()).toBe(1);
    const index = readIndex();
    expect(index.totalSkills).toBe(1);
    expect(index.skills.alpha.name).toBe("alpha");
    expect(index.skills.alpha.description).toBe("Does a thing.");
    expect(index.generated).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  test("skips a skill with no frontmatter", () => {
    writeSkill("bare", null);

    expect(generateSkillIndex()).toBe(0);
  });

  test("skips a skill whose frontmatter has no name", () => {
    writeSkill("nameless", "description: Has no name field.");

    expect(generateSkillIndex()).toBe(0);
  });

  test("indexes a named skill that has no description", () => {
    writeSkill("terse", "name: terse");

    expect(generateSkillIndex()).toBe(1);
    expect(readIndex().skills.terse.description).toBe("");
  });

  test("strips surrounding quotes from the description", () => {
    writeSkill("quoted", 'name: quoted\ndescription: "Quoted text."');

    expect(readIndexAfterGenerate().skills.quoted.description).toBe("Quoted text.");
  });

  test("reads a folded description in full, not its '>' marker", () => {
    writeSkill(
      "folded",
      "name: folded\ndescription: >\n  Builds things.\n  Use when asked."
    );

    expect(readIndexAfterGenerate().skills.folded.description).toBe(
      "Builds things. Use when asked."
    );
  });

  test("keeps a skill's declared triggers, and gives one that declares none its name", () => {
    writeSkill(
      "declared",
      "name: declared\ndescription: Use when researching.\nmetadata:\n  triggers:\n    - slide deck"
    );
    writeSkill("lead-profile", "name: lead-profile\ndescription: Use when researching.");

    const { skills } = readIndexAfterGenerate();
    expect(skills.declared.triggers).toEqual(["slide deck"]);
    expect(skills["lead-profile"].triggers).toEqual(["lead-profile"]);
  });

  test("indexes a regex trigger that compiles and leaves out, and logs, one that does not", () => {
    const logged = spyOn(log, "logError").mockImplementation(() => {});
    writeSkill(
      "ship",
      "name: ship\nmetadata:\n  triggers:\n    - ship\n    - /\\bprod\\b/i\n    - /(prod)+/"
    );

    expect(readIndexAfterGenerate().skills.ship.triggers).toEqual([
      "ship",
      "/\\bprod\\b/i",
    ]);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]?.[0]).toBe("skill-index:regex");
    expect(String(logged.mock.calls[0]?.[1])).toContain("ship /(prod)+/");
    logged.mockRestore();
  });

  test("counts every valid skill", () => {
    writeSkill("one", "name: one");
    writeSkill("two", "name: two");
    writeSkill("three", "name: three");

    expect(generateSkillIndex()).toBe(3);
  });
});

function readIndexAfterGenerate() {
  generateSkillIndex();

  return readIndex();
}

describe("linkPersonalSkill", () => {
  test("throws when the skill is not in the PAL store", () => {
    expect(() => linkPersonalSkill("ghost")).toThrow("No skill found");
  });

  test("links only into agents whose skills directory exists", () => {
    writeSkill("mine", "name: mine");
    mkdirSync(resolve(AGENT_DIRS.PAL_CLAUDE_DIR, "skills"), { recursive: true });
    mkdirSync(resolve(AGENT_DIRS.PAL_CODEX_DIR, "skills"), { recursive: true });

    const linked = linkPersonalSkill("mine");

    expect(linked.sort()).toEqual(["claude", "codex"]);
    expect(existsSync(resolve(AGENT_DIRS.PAL_CURSOR_DIR, "skills", "mine"))).toBe(false);
  });

  test("creates a symlink rather than a copy", () => {
    writeSkill("mine", "name: mine");
    mkdirSync(resolve(AGENT_DIRS.PAL_CLAUDE_DIR, "skills"), { recursive: true });

    linkPersonalSkill("mine");

    const link = resolve(AGENT_DIRS.PAL_CLAUDE_DIR, "skills", "mine");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(existsSync(resolve(link, "SKILL.md"))).toBe(true);
  });

  test("returns an empty list when no agent is installed", () => {
    writeSkill("mine", "name: mine");

    expect(linkPersonalSkill("mine")).toEqual([]);
  });

  test("is idempotent — re-linking leaves one symlink", () => {
    writeSkill("mine", "name: mine");
    mkdirSync(resolve(AGENT_DIRS.PAL_CLAUDE_DIR, "skills"), { recursive: true });

    linkPersonalSkill("mine");
    const second = linkPersonalSkill("mine");

    expect(second).toEqual(["claude"]);
    expect(
      lstatSync(resolve(AGENT_DIRS.PAL_CLAUDE_DIR, "skills", "mine")).isSymbolicLink()
    ).toBe(true);
  });
});
