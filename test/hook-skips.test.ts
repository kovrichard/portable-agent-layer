import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as log from "../src/core/log";
import { reload } from "../src/core/settings";
import * as shield from "../src/incubator/shield";
import { guardHookBypass } from "../src/incubator/shield";
import { checkBashCommand } from "../src/safety/security";
import { decideRefusal } from "../src/safety/security-gate";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const ruleOf = (command: string) => guardHookBypass(command)?.rule ?? null;

describe("skipping the hooks with --no-verify or commit's -n", () => {
  test.each([
    "git commit --no-verify -m wip",
    "git commit -n -m wip",
    'git commit -m "wip" -n',
    "git commit -anm wip",
    "git commit --amend --no-verify",
    "git commit --amend --no-edit -n",
    "git push --no-verify",
    "git push --no-verify origin HEAD",
    "git -C ../repo commit -n -m x",
    "git --git-dir=.git --no-pager commit -n",
    "git --git-dir .git commit -n",
    "git --work-tree=/w commit -n",
    "git --namespace ns commit -n",
    "/usr/bin/git commit -n",
    "cd repo && git add -A && git commit -nm wip && git push",
    "out=$(git commit --no-verify -m x)",
    "sudo git commit --no-verify",
    "env GIT_AUTHOR_NAME=x git commit --no-verify",
    "rtk git commit --no-verify -m wip",
    "nohup git push --no-verify &",
    `bash -c "git commit --no-verify -m wip"`,
    `sh -lc 'cd /r && git commit -n'`,
    "bash <<'EOF'\ngit commit --no-verify -m wip\nEOF",
  ])("%s", (command) => {
    expect(guardHookBypass(command)).toEqual({ action: "deny", rule: "no-verify" });
  });
});

describe("pointing git at other hooks", () => {
  test.each([
    "git -c core.hooksPath=/dev/null commit -m x",
    "git -c core.hookspath= push",
    "git --config-env=core.hooksPath=EMPTY commit",
    "git --config-env core.hooksPath=EMPTY commit",
    "git config core.hooksPath /dev/null",
    "git config --local core.hooksPath .nohooks",
    "git config set core.hooksPath x",
    "git config --unset core.hooksPath",
    "git config --unset-all core.hooksPath",
    "git config unset core.hooksPath",
    "git config core.hooksPath /dev/null 2>/dev/null",
  ])("%s", (command) => {
    expect(ruleOf(command)).toBe("hooks-path");
  });
});

describe("an environment that tells the hook managers to stand down", () => {
  test.each([
    "HUSKY=0 git commit -m x",
    "HUSKY='0' git push",
    "HUSKY_SKIP_HOOKS=1 git commit -m x",
    "SKIP=lint,test git commit -m x",
    "env HUSKY=0 git commit -m x",
    "sudo SKIP=biome git push",
    "export HUSKY=0; git push",
    "export PATH=/x HUSKY_SKIP_HOOKS=true; git commit",
  ])("%s", (command) => {
    expect(ruleOf(command)).toBe("skip-env");
  });
});

describe("the forms an agent types by habit", () => {
  test.each([
    ["git commit -m x \\\n  --no-verify", "no-verify"],
    ["git commit -m x \\\r\n  --no-verify", "no-verify"],
    ["git commit --no-veri -m x", "no-verify"],
    ["git push --no-verif", "no-verify"],
    ["timeout 60 git push --no-verify", "no-verify"],
    ["timeout -k 5 1.5m git push --no-verify", "no-verify"],
    ["nice -n 5 git commit -n", "no-verify"],
    ["if bun test; then git commit --no-verify -m x; fi", "no-verify"],
    ["for f in a b; do git commit -n -m $f; done", "no-verify"],
    ["! git push --no-verify", "no-verify"],
    ["{ git push --no-verify; }", "no-verify"],
    ["git.exe commit --no-verify", "no-verify"],
    ["git am -n < x.patch", "no-verify"],
    ["git merge --no-verify topic", "no-verify"],
    ["git rebase --no-verify main", "no-verify"],
    ["git cherry-pick --no-verify abc", "no-verify"],
    ["git pull --no-verify", "no-verify"],
    ["git revert --no-verify abc", "no-verify"],
    ["git am -3n x.patch", "no-verify"],
    ["git commit 2> log -n -m x", "no-verify"],
    ["LEFTHOOK=false git push", "skip-env"],
    [
      "GIT_CONFIG_COUNT=11 GIT_CONFIG_KEY_10=core.hooksPath GIT_CONFIG_VALUE_10=/x git push",
      "hooks-path",
    ],
    [`git commit -m "say \\"no\\"" --no-verify`, "no-verify"],
    ["git commit -m 'don'\\''t' -n", "no-verify"],
    ["export SKIP=lint; git commit -m x", "skip-env"],
    ["$env:HUSKY=0; git commit -m x", "skip-env"],
    ['$env:HUSKY = "0"; git push', "skip-env"],
    ["LEFTHOOK=0 git commit -m x", "skip-env"],
    [
      "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit",
      "hooks-path",
    ],
  ])("%s", (command, rule) => {
    expect(String(ruleOf(command))).toBe(rule);
  });
});

test("a long line full of << is judged at once", () => {
  const line = `echo '${"cout << x << y << endl; ".repeat(4_000)}' > a.cpp`;
  const startedAt = performance.now();

  expect(guardHookBypass(line)).toBeNull();
  expect(guardHookBypass(`${"cat <<A <<B\n".repeat(4_000)}`)).toBeNull();
  expect(guardHookBypass(`git commit -m "${'\\"'.repeat(50_000)}"`)).toBeNull();
  expect(performance.now() - startedAt).toBeLessThan(1_000);
});

describe("look-alikes leave the guard quiet", () => {
  test.each([
    `git commit -m "fix: say \\"no\\" to --no-verify in hooks"`,
    "git commit -m 'fix: don'\\''t pass -n to head'",
    `git commit --message="use --no-verify never"`,
    `git commit --message "--no-verify"`,
    `git commit -m"use -n never"`,
    `git commit -m "x" # hooks run, no --no-verify`,
    "# git commit --no-verify\ngit commit -m x",
    `git grep "--no-verify"`,
    "git log -S --no-verify",
    "export SKIP=1; bun test",
    "export HUSKY=0",
    "git commit -m x; export HUSKY=0; bun install",
    "git -c core.hooksPath=/dev/null clone https://example.com/a.git",
    "git commit -m @'\nit's why\ngit commit -n\n'@",
    "LEFTHOOK=10 git push",
    "LEFTHOOK=0x git push",
    "git push x--no-verify",
    "git push --no-verify-signatures-of-mine",
    "git am patch-n",
    "git am --signoff-n x.patch",
    "git am -Cn x.patch",
    "git commit -m x > -n",
    "MY_GIT_CONFIG_KEY_0=core.hooksPath git push",
    "echo $env:HUSKY=0; git push",
    "$env:HUSKY=0 1; git push",
    "echo SKIP=1; git push",
    "svn commit --no-verify",
    "git push origin HUSKY=0",
    "git merge -n topic",
    "git rebase -n main",
    "git commit -m x#1 -a",
    "cat <<EOF\nno end; git status",
    "git log -n 5",
    "git log --oneline -n 3",
    "git push -n origin main",
    "git clean -n",
    "git commit -m wip",
    "git commit -am wip",
    "git commit -uno -m wip",
    "git commit -m -n",
    "git commit -F msg.txt -- -n",
    "grep -n no-verify src/a.ts",
    "rg --no-verify docs",
    `git commit -m "never use --no-verify here"`,
    `git commit -m 'git commit -n; git push --no-verify'`,
    "git commit -F - <<'EOF'\nwhy we skip --no-verify\ngit commit -n\nEOF",
    `git commit -m "$(cat <<'EOF'\nHUSKY=0 git push --no-verify\nEOF\n)"`,
    `echo "git commit --no-verify"`,
    "git config core.hooksPath",
    "git config core.hooksPath 2>/dev/null",
    "git config core.hooksPath > /tmp/path",
    "git config core.hooksPath 2>&1 | head -1",
    "git config --get core.hooksPath",
    "git config --get core.hooksPath 2>/dev/null",
    "git config --global --get core.hooksPath",
    "git config get core.hooksPath",
    "git config --get-all core.hooksPath",
    "git config --show-origin core.hooksPath",
    "git config core.editor vim",
    "git -c user.name=x commit -m y",
    "git -C core.hooksPath status",
    "HUSKY=1 git commit -m x",
    "SKIP= git commit -m x",
    "HUSKY=0 bun install",
    "export HUSKY=1 SKIP=",
    "constructor=1 git status",
    "bash script.sh",
    `bash -c "git status"`,
    "cat <<'EOF'\ngit commit --no-verify\nEOF",
    "",
  ])("%s", (command) => {
    expect(guardHookBypass(command)).toBeNull();
  });
});

describe("the pre-tool gate", () => {
  const call = (toolName: string, toolInput: Record<string, unknown>) => ({
    hook_event_name: "PreToolUse",
    session_id: "s1",
    tool_name: toolName,
    tool_input: toolInput,
  });

  test.each([
    "git commit --no-verify -m x",
    "git commit -n -m x",
    "git push --no-verify",
    "HUSKY=0 git push",
    "git -c core.hooksPath=/dev/null push",
  ])("refuses %s, in the wrapped and the flat shape", (command) => {
    for (const input of [call("Bash", { command }), { command }])
      expect(decideRefusal(input, "/work")?.command).toBe(command);
  });

  test.each(["PowerShell", "Monitor"])("covers Claude Code's %s tool too", (tool) => {
    const command = "git push --no-verify";
    const settings = readFileSync("assets/templates/settings.claude.json", "utf-8");
    const gate = JSON.parse(settings).hooks.PreToolUse.find((entry: object) =>
      JSON.stringify(entry).includes("SecurityValidator")
    );

    expect(decideRefusal(call(tool, { command }), "/work")?.command).toBe(command);
    expect(gate.matcher.split("|")).toContain(tool);
  });

  test("a check that breaks is logged and lets the command through", () => {
    const guard = spyOn(shield, "guardHookBypass").mockImplementation(() => {
      throw new Error("boom");
    });
    const logged = spyOn(log, "logError").mockImplementation(() => {});

    expect(checkBashCommand("git status")).toBeNull();
    expect(logged.mock.calls[0]?.[0]).toBe("security:hook-skips");
    guard.mockRestore();
    logged.mockRestore();
  });

  test("says what to do instead, and who may still skip them", () => {
    const refusal = decideRefusal(call("Bash", { command: "git commit -n" }), "/work");

    expect(refusal?.message).toContain("Git hooks are never skipped");
    expect(refusal?.message).toContain("Fix what the failing hook reports");
    expect(refusal?.message).toContain("the user can run the command themselves");
  });

  test("a command that is dangerous too is refused for the danger", () => {
    const dangerous = `git commit -n; ${"rm -r"}${"f /"}`;

    expect(decideRefusal({ command: dangerous }, "/work")?.reason).not.toContain("hooks");
  });

  test("lets a commit that only mentions the flag through", () => {
    const command = `git commit -m "never use --no-verify here"`;

    expect(decideRefusal(call("Bash", { command }), "/work")).toBeNull();
  });
});
