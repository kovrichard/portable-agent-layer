import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { noShareRulesHelp } from "../src/cli/team-share";
import { freshTestDir } from "./lib/test-home";

let dir: string;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
});

test("with no rules, it prints a ready rule for the repositories of this folder's owner", () => {
  mkdirSync(resolve(dir, ".git"), { recursive: true });
  writeFileSync(
    resolve(dir, ".git/config"),
    '[remote "origin"]\n\turl = git@github.com:acme/widgets.git\n'
  );

  expect(noShareRulesHelp(dir)).toContain(
    `pal cli settings set team.share '[{"remote":"github.com/acme/*","events":["ticket"]}]'`
  );
});

test("in a repository without a remote, the rule names a placeholder to replace", () => {
  mkdirSync(resolve(dir, ".git"), { recursive: true });
  writeFileSync(resolve(dir, ".git/config"), "[core]\n\tbare = false\n");

  expect(noShareRulesHelp(dir)).toContain(`"remote":"github.com/<org>/*"`);
  expect(noShareRulesHelp(dir)).toContain("pal cli team share enable");
});
