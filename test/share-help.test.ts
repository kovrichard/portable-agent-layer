import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { noShareRulesHelp, previewNextSteps } from "../src/cli/team-share";
import { createStyle } from "../src/cli/ui/style";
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

test("commands are painted the way doctor paints them, on a colour terminal", () => {
  const style = createStyle({
    rich: true,
    color: "truecolor",
    unicode: true,
    width: 100,
  });

  expect(noShareRulesHelp(dir, style)).toContain(style.cmd("pal cli team share enable"));
  expect(previewNextSteps(style)).toContain(
    style.cmd("pal cli team share backfill --since <date>")
  );
});

test("in a repository without a remote, the rule names a placeholder to replace", () => {
  mkdirSync(resolve(dir, ".git"), { recursive: true });
  writeFileSync(resolve(dir, ".git/config"), "[core]\n\tbare = false\n");

  expect(noShareRulesHelp(dir)).toContain(`"remote":"github.com/<org>/*"`);
  expect(noShareRulesHelp(dir)).toContain("pal cli team share enable");
});
