import { beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { parseLines } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { observeTurn } from "../src/opinions/interaction";
import { skillUsesSince } from "../src/silver/skill-uses";
import { filesAsLoaded, loadedSkill } from "../src/usage/loaded-skill";
import { logToolCall } from "../src/usage/tool-events";
import { freshTestDir } from "./lib/test-home";

let HOME: string;

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(HOME, "pal");
  process.env.PAL_CLAUDE_DIR = resolve(HOME, "claude");
  reload();
});

function skillFile(path: string, text: string, root = "pal/skills"): void {
  const file = resolve(HOME, root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const textRows = () =>
  parseLines<Record<string, unknown>>(
    resolve(storeLocation("event-text"), `${new Date().toISOString().slice(0, 7)}.jsonl`)
  );

describe("a skill as it stood when it was loaded", () => {
  test("its text is SKILL.md, and its hash changes with any of its files", () => {
    skillFile("deploy/SKILL.md", "Run the deploy.");
    skillFile("deploy/tools/go.ts", "one");
    const before = loadedSkill("deploy", HOME);
    skillFile("deploy/tools/go.ts", "two");
    const after = loadedSkill("deploy", HOME);

    expect(before?.text).toBe("Run the deploy.");
    expect(before?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(after?.hash).not.toBe(before?.hash);
  });

  test("installed packages and hidden files are not the skill", () => {
    skillFile("deploy/SKILL.md", "Run the deploy.");
    const before = loadedSkill("deploy", HOME);
    skillFile("deploy/node_modules/x/index.js", "x");
    skillFile("deploy/.cache/y", "y");

    expect(loadedSkill("deploy", HOME)?.hash).toBe(before?.hash);
  });

  test("the agent's own folder wins over PAL's, and a project's skill is found", () => {
    skillFile("deploy/SKILL.md", "PAL's");
    skillFile("deploy/SKILL.md", "the user's", "claude/skills");
    skillFile("local/SKILL.md", "the project's", "repo/.claude/skills");

    expect(loadedSkill("deploy", HOME)?.text).toBe("the user's");
    expect(loadedSkill("local", resolve(HOME, "repo"))?.text).toBe("the project's");
  });

  test("a built-in command, a plugin's skill, a path and no name are no skill PAL can read", () => {
    skillFile("SKILL.md", "outside", "pal");

    expect(loadedSkill("clear", HOME)).toBeNull();
    expect(loadedSkill("team:deploy", HOME)).toBeNull();
    expect(loadedSkill("..", HOME)).toBeNull();
    expect(loadedSkill(null, HOME)).toBeNull();
  });
});

describe("the other files of a skill", () => {
  const WANTED = ["guide.md"];

  function deployWithGuide() {
    skillFile("deploy/SKILL.md", "Run the deploy.");
    skillFile("deploy/guide.md", "Ask first.");
    skillFile("deploy/tools/go.ts", "go");

    return loadedSkill("deploy", HOME);
  }

  test("are named at the load, without SKILL.md", () => {
    expect(deployWithGuide()?.files).toEqual(["guide.md", "tools/go.ts"]);
  });

  test("can be read later, as long as nothing in the skill changed", () => {
    const { dir = "", hash = "" } = deployWithGuide() ?? {};

    expect(filesAsLoaded(dir, hash, WANTED)).toEqual([
      { name: "guide.md", text: "Ask first." },
    ]);
    skillFile("deploy/guide.md", "Never ask.");
    expect(filesAsLoaded(dir, hash, WANTED)).toEqual([]);
  });

  test("are none when the folder is gone", () => {
    expect(filesAsLoaded(resolve(HOME, "gone"), "h", WANTED)).toEqual([]);
  });
});

describe("recording the load", () => {
  test.skipIf(process.platform === "win32")(
    "a file PAL may not read costs the skill's text, never the turn or the call",
    () => {
      skillFile("deploy/SKILL.md", "Run the deploy.");
      skillFile("deploy/secret.md", "Mine alone.");
      const { dir = "", hash = "" } = loadedSkill("deploy", HOME) ?? {};
      chmodSync(resolve(dir, "secret.md"), 0o000);
      observeTurn("/deploy to staging", "s1");
      logToolCall({
        session_id: "s1",
        tool_name: "Skill",
        tool_input: { skill: "deploy" },
      });

      expect(skillUsesSince(null).map((u) => [u.skill, u.hash])).toEqual([
        ["deploy", null],
        ["deploy", null],
      ]);
      expect(filesAsLoaded(dir, hash, ["secret.md"])).toEqual([]);
    }
  );

  test("a Skill call carries the hash, and the text sits beside its arguments", () => {
    skillFile("deploy/SKILL.md", "Run the deploy.");
    skillFile("deploy/guide.md", "Ask first.");
    logToolCall({
      session_id: "s1",
      tool_name: "Skill",
      tool_input: { skill: "deploy" },
    });

    expect(skillUsesSince(null)).toMatchObject([
      { skill: "deploy", hash: loadedSkill("deploy", HOME)?.hash, agentId: null },
    ]);
    expect(textRows()[0]).toMatchObject({
      skillText: "Run the deploy.",
      skillDir: resolve(HOME, "pal/skills/deploy"),
      skillFiles: ["guide.md"],
    });
  });

  test("a slash command that names a skill carries them too", () => {
    skillFile("deploy/SKILL.md", "Run the deploy.");
    observeTurn("/deploy to staging", "s1");
    observeTurn("/clear", "s1");

    expect(skillUsesSince(null).map((u) => [u.skill, u.hash !== null])).toEqual([
      ["deploy", true],
      ["clear", false],
    ]);
    expect(textRows().map((row) => row.skillText)).toEqual([
      "Run the deploy.",
      undefined,
    ]);
  });

  test("a subagent's call says whose it was", () => {
    skillFile("deploy/SKILL.md", "Run the deploy.");
    logToolCall({
      session_id: "s1",
      agent_id: "a7",
      tool_name: "Skill",
      tool_input: { skill: "deploy" },
    });

    expect(skillUsesSince(null)).toMatchObject([{ agentId: "a7" }]);
  });
});
