import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { eventsSince } from "../src/bronze/events";
import { contentFor } from "../src/bronze/evidence";
import * as log from "../src/core/log";
import { reload } from "../src/core/settings";
import { runPostToolHandlers } from "../src/hooks/lib/post-tool";
import * as shield from "../src/incubator/shield";
import { guardHookBypass } from "../src/incubator/shield";
import {
  hookBypassEvents,
  recordHookBypassGuard,
} from "../src/safety/hook-bypass-shadow";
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
    "git config --get core.hooksPath",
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

describe("the shadow log", () => {
  const payload = (toolName: string, toolInput: Record<string, unknown>) => ({
    hook_event_name: "PostToolUse",
    session_id: "s1",
    tool_name: toolName,
    tool_input: toolInput,
    tool_response: "",
  });

  test("records what the guard would do, the command kept as content", () => {
    const from = new Date(Date.now() - 1000);
    recordHookBypassGuard(payload("Bash", { command: "git commit -n -m x" }));
    recordHookBypassGuard(payload("Bash", { command: "git commit -m x" }));

    const events = eventsSince("hook_bypass_guarded", from);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      session: "s1",
      mode: "shadow",
      tool: "Bash",
      wouldAct: "deny",
      rule: "no-verify",
    });
    expect(contentFor(events[0]?.id ?? "")).toMatchObject({
      command: "git commit -n -m x",
    });
  });

  test("the events a call would log", () => {
    expect(hookBypassEvents(payload("Bash", { command: "HUSKY=0 git push" }))).toEqual([
      {
        fields: { mode: "shadow", tool: "Bash", wouldAct: "deny", rule: "skip-env" },
        session: "s1",
        command: "HUSKY=0 git push",
      },
    ]);
  });

  test.each(["command", "commandLine", "CommandLine", "script"])(
    "a shell command under %s is judged",
    (key) => {
      const events = hookBypassEvents(payload("Bash", { [key]: "git push --no-verify" }));
      expect(events.map((e) => e.fields.rule)).toEqual(["no-verify"]);
    }
  );

  test("no tool call, no command, or a harmless one logs nothing", () => {
    expect(hookBypassEvents({ hook_event_name: "PostToolUse" })).toEqual([]);
    expect(hookBypassEvents(payload("Read", { file_path: "a.ts" }))).toEqual([]);
    expect(hookBypassEvents(payload("Bash", { command: "git status" }))).toEqual([]);
  });

  test("every tool call the post-tool hook sees goes through the guard", () => {
    const from = new Date(Date.now() - 1000);
    runPostToolHandlers(payload("Bash", { command: "git push --no-verify" }), [
      "--only=events",
    ]);

    expect(eventsSince("hook_bypass_guarded", from)).toHaveLength(1);
  });

  test("a guard that throws is logged under its own name, not raised into the hook", () => {
    const guard = spyOn(shield, "guardHookBypass").mockImplementation(() => {
      throw new Error("boom");
    });
    const logged = spyOn(log, "logError").mockImplementation(() => {});

    expect(() =>
      recordHookBypassGuard(payload("Bash", { command: "git commit -n" }))
    ).not.toThrow();
    expect(logged.mock.calls[0]?.[0]).toBe("events:hook_bypass_guarded");
    guard.mockRestore();
    logged.mockRestore();
  });
});
