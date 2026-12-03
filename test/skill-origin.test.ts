import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { shippedSkillNames } from "../src/context/skill-origin";
import { freshTestDir } from "./lib/test-home";

let PKG: string;

beforeEach(() => {
  PKG = freshTestDir(import.meta.file);
  process.env.PAL_PKG = PKG;
});

const skill = (...dirs: string[]) => {
  mkdirSync(resolve(PKG, ...dirs), { recursive: true });
  writeFileSync(resolve(PKG, ...dirs, "SKILL.md"), "# skill\n");
};

describe("the skills PAL ships", () => {
  test("are its own skills and its plugins' skills, each folder with a SKILL.md", () => {
    skill("assets", "skills", "think");
    mkdirSync(resolve(PKG, "assets", "skills", "half-done"), { recursive: true });
    skill("assets", "plugins", "factory", "skills", "po");
    mkdirSync(resolve(PKG, "assets", "plugins", "factory", "skills", "empty"), {
      recursive: true,
    });
    mkdirSync(resolve(PKG, "assets", "plugins", "hooks-only"), { recursive: true });

    expect([...shippedSkillNames()].sort()).toEqual(["factory:po", "think"]);
  });

  test("are none when the package ships no assets", () => {
    expect([...shippedSkillNames()]).toEqual([]);
  });
});
