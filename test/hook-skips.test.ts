import { beforeEach, describe, expect, test } from "bun:test";
import { reload } from "../src/core/settings";
import { guardHookBypass } from "../src/incubator/shield";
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
    "export HUSKY=0",
    "export PATH=/x HUSKY_SKIP_HOOKS=true; git commit",
  ])("%s", (command) => {
    expect(ruleOf(command)).toBe("skip-env");
  });
});

describe("look-alikes leave the guard quiet", () => {
  test.each([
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
