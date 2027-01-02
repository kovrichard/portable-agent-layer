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

const RETIRED = ["dark-factory:build-with-agents", "dark-factory:po"];

describe("the skills PAL ships", () => {
  test("are its skill folders with a SKILL.md, and those of the plugin it retired", () => {
    mkdirSync(resolve(PKG, "assets", "skills", "think"), { recursive: true });
    writeFileSync(resolve(PKG, "assets", "skills", "think", "SKILL.md"), "# skill\n");
    mkdirSync(resolve(PKG, "assets", "skills", "half-done"), { recursive: true });

    expect([...shippedSkillNames()].sort()).toEqual([...RETIRED, "think"]);
  });

  test("are only the retired plugin's when the package ships no assets", () => {
    expect([...shippedSkillNames()].sort()).toEqual(RETIRED);
  });
});
