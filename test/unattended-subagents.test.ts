import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { allEventsSince } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { scopeOf } from "../src/progress/progress-tree";
import { newRun, type Run, readRun, writeRun } from "../src/safety/run-mode";
import { runModeRefusal, unattendedStopReason } from "../src/safety/run-mode-gate";
import { settleLaunch, subagentStopped } from "../src/safety/run-subagents";
import { decideRefusal } from "../src/safety/security-gate";
import { freshTestDir } from "./lib/test-home";

const MINUTE = 60_000;
const NO_SUBAGENTS =
  "Unattended run: one process at a time, so no subagents or workflows. Do the step yourself.";
const AT_THE_LIMIT = "subagents are running";

let root: string;
let main: string;
let worktree: string;

beforeEach(() => {
  root = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(root, "pal");
  process.env.PAL_CLAUDE_DIR = resolve(root, "claude");
  reload();
  main = resolve(root, "shop");
  worktree = resolve(main, ".claude", "worktrees", "agent-1");
  const gitDir = resolve(main, ".git", "worktrees", "agent-1");
  mkdirSync(gitDir, { recursive: true });
  mkdirSync(worktree, { recursive: true });
  writeFileSync(resolve(worktree, ".git"), `gitdir: ${gitDir}\n`);
});

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * MINUTE);

function startRun(subagents?: number, extra: Partial<Run> = {}): void {
  const run = newRun({
    kind: "unattended",
    scope: scopeOf(main),
    until: inMinutes(60),
    subagents,
  });
  writeRun({ ...run, ...extra });
}

function launch(callId: string, input: object = { isolation: "worktree" }, cwd = main) {
  const call = {
    hook_event_name: "PreToolUse",
    tool_name: "Agent",
    tool_use_id: callId,
    tool_input: { description: "d", prompt: "p", ...input },
  };

  return decideRefusal(call, cwd)?.message ?? null;
}

function afterLaunch(callId: string, event: string, result?: object): void {
  const payload = {
    hook_event_name: event,
    tool_name: "Agent",
    tool_use_id: callId,
    tool_input: { isolation: "worktree" },
    tool_response: result,
  };
  settleLaunch(payload, main);
}

function launchInBackground(callId: string, agentId: string): void {
  expect(launch(callId)).toBeNull();
  afterLaunch(callId, "PostToolUse", { status: "async_launched", agentId });
}

const going = (...ids: string[]) =>
  ids.map((id) => ({ id, type: "subagent", status: "running" }));

function finish(agentId: string, stillGoing: string[] = [], now = new Date()): void {
  const payload = {
    hook_event_name: "SubagentStop",
    agent_id: agentId,
    agent_type: "general-purpose",
    background_tasks: going(agentId, ...stillGoing),
  };
  subagentStopped(payload, worktree, now);
}

function defineAgent(dir: string, name: string, frontmatter: string): void {
  mkdirSync(resolve(dir, "agents"), { recursive: true });
  writeFileSync(
    resolve(dir, "agents", `${name}.md`),
    `---\nname: ${name}\n${frontmatter}\n---\nDo it.\n`
  );
}

describe("a run that allows no subagents", () => {
  test("refuses one in its own worktree in the words it always used", () => {
    startRun();
    expect(launch("t1")).toBe(NO_SUBAGENTS);
    expect(launch("t2", { subagent_type: "Explore" })).toBe(NO_SUBAGENTS);
  });

  test("holds the main agent even while a subagent from before the run is going", () => {
    startRun();
    expect(unattendedStopReason(main, new Date(), ["a1"])).toContain("Unattended until");
    expect(readRun(scopeOf(main))?.stopBlocks).toBe(1);
  });
});

describe("a launch under a run that allows subagents", () => {
  test("goes through in a worktree of its own, whatever the tool is called", () => {
    startRun(3);

    for (const tool of ["Agent", "Task", "spawn_agent"])
      expect(
        runModeRefusal({ tool, callId: tool, isolation: "worktree" }, main)
      ).toBeNull();
  });

  test("is refused when it would share the checkout, and says how to fix it", () => {
    startRun(2);

    for (const input of [{}, { isolation: "remote" }, { subagent_type: "my-writer" }]) {
      const refusal = launch("t1", input);
      expect(refusal).toContain('isolation: "worktree"');
      expect(refusal).not.toContain(AT_THE_LIMIT);
    }
  });

  test("goes through without a worktree for a built-in read-only type", () => {
    startRun(3);

    for (const type of ["Explore", "Plan", "claude-code-guide"])
      expect(launch(type, { subagent_type: type })).toBeNull();
  });

  test("goes through for a type whose own definition lists no tool that edits", () => {
    startRun(4);
    const user = resolve(root, "claude");
    defineAgent(user, "finder", "tools: Read, Grep, Bash(git log:*)");
    defineAgent(resolve(main, ".claude"), "reader", "tools:\n  - Read\n  - WebFetch");

    for (const type of ["finder", "reader"])
      expect(launch(type, { subagent_type: type })).toBeNull();
  });

  test.each([
    ["lists an edit tool", "tools: Read, Edit"],
    ["lists one in brackets", 'tools: ["Read", "Write"]'],
    ["lists one with a path rule", "tools:\n  - Read\n  - NotebookEdit(docs/**)"],
    ["lists every tool", 'tools: "*"'],
    ["lists no tools, so has them all", "model: haiku"],
  ])("is refused for a type whose definition %s", (_what, frontmatter) => {
    startRun(2);
    defineAgent(resolve(root, "claude"), "helper", frontmatter);
    expect(launch("t1", { subagent_type: "helper" })).toContain('isolation: "worktree"');
  });

  test("trusts the project's definition over the user's of the same name", () => {
    startRun(2);
    defineAgent(resolve(root, "claude"), "helper", "tools: Read");
    defineAgent(resolve(main, ".claude"), "helper", "tools: Read, Write");
    expect(launch("t1", { subagent_type: "helper" })).toContain('isolation: "worktree"');
  });

  test("is refused once as many are running as the run allows, and says so", () => {
    startRun(2);
    expect(launch("t1")).toBeNull();
    expect(launch("t2", { subagent_type: "Explore" })).toBeNull();
    const refusal = launch("t3");
    expect(refusal).toContain(`2 of 2 ${AT_THE_LIMIT}`);
    expect(refusal).not.toContain('isolation: "worktree"');
  });

  test("never covers a workflow or a question", () => {
    startRun(4);
    expect(runModeRefusal({ tool: "Workflow", isolation: "worktree" }, main)).toContain(
      "no workflows"
    );
    expect(runModeRefusal({ tool: "AskUserQuestion" }, main)).toContain(
      "nobody can answer"
    );
  });
});

describe("a slot is free again", () => {
  beforeEach(() => startRun(1));

  test("when its subagent finishes, though the slot was taken from another folder", () => {
    launchInBackground("t1", "a1");
    expect(launch("t2")).toContain(AT_THE_LIMIT);
    finish("a1");
    expect(launch("t3")).toBeNull();
  });

  test.each(["PermissionDenied", "PostToolUseFailure"])(
    "when its launch ends in %s",
    (event) => {
      expect(launch("t1")).toBeNull();
      afterLaunch("t1", event);
      expect(launch("t2")).toBeNull();
    }
  );

  test("when a subagent the main agent waited for returns its result", () => {
    expect(launch("t1")).toBeNull();
    afterLaunch("t1", "PostToolUse", { status: "completed", agentId: "a1" });
    expect(launch("t2")).toBeNull();
  });

  test("when its subagent died without a word and the main agent ends its turn", () => {
    launchInBackground("t1", "a1");
    expect(unattendedStopReason(main, new Date(), [])).toContain("next approved task");
    expect(launch("t2")).toBeNull();
  });

  test("when another hook refused the launch and the main agent ends its turn", () => {
    expect(launch("t1")).toBeNull();
    unattendedStopReason(main, new Date(), []);
    expect(launch("t2")).toBeNull();
  });

  test("when its file is damaged and the main agent ends its turn", () => {
    expect(launch("t1")).toBeNull();
    const dir = resolve(root, "pal", "cache", "run-mode");

    for (const name of readdirSync(dir).filter((file) => !file.endsWith(".json")))
      writeFileSync(resolve(dir, name), "{not");
    expect(launch("t2")).toContain(AT_THE_LIMIT);
    unattendedStopReason(main, new Date(), []);
    expect(launch("t3")).toBeNull();
  });
});

describe("the slots after a stop", () => {
  beforeEach(() => startRun(2));

  test("lose a subagent that died, as soon as any other one finishes", () => {
    launchInBackground("t1", "dead");
    launchInBackground("t2", "a2");
    finish("a2");
    expect(launch("t3")).toBeNull();
    expect(launch("t4")).toBeNull();
  });

  test("keep a launch still on its way when another subagent finishes", () => {
    launchInBackground("t1", "a1");
    expect(launch("t2")).toBeNull();
    finish("a1");
    expect(launch("t3")).toBeNull();
    expect(launch("t4")).toContain(AT_THE_LIMIT);
  });

  test("drop a launch that has been on its way for too long", () => {
    launchInBackground("t1", "a1");
    expect(launch("t2")).toBeNull();
    finish("a1", [], inMinutes(5));
    expect(launch("t3")).toBeNull();
    expect(launch("t4")).toBeNull();
  });

  test("count a subagent that was resumed and so went past the gate", () => {
    unattendedStopReason(main, new Date(), ["resumed"]);
    expect(launch("t1")).toBeNull();
    expect(launch("t2")).toContain(AT_THE_LIMIT);
  });

  test("free only the finished one when the payload does not list who is running", () => {
    launchInBackground("t1", "a1");
    launchInBackground("t2", "a2");
    subagentStopped({ agent_id: "a1" }, worktree);
    expect(launch("t3")).toBeNull();
    expect(launch("t4")).toContain(AT_THE_LIMIT);
  });
});

describe("the main agent's stop", () => {
  test("ends the turn while a subagent is going, uses no block and is on record", () => {
    startRun(2);
    launchInBackground("t1", "a1");
    expect(unattendedStopReason(main, new Date(), ["a1"])).toBeNull();
    expect(readRun(scopeOf(main))?.stopBlocks).toBe(0);
    const events = allEventsSince(inMinutes(-1)).filter((e) => e.type === "deadline_run");
    expect(events.map((e) => [e.change, e.subagents])).toEqual([["waiting", 2]]);
  });

  test.each([
    ["no subagent is going", []],
    ["the agent does not say who is going", null],
  ])("is sent back as before when %s", (_when, running) => {
    startRun(2);
    launch("t1");
    expect(unattendedStopReason(main, new Date(), running)).toContain(
      "take the next approved task"
    );
    expect(readRun(scopeOf(main))?.stopBlocks).toBe(1);
  });
});

describe("a subagent in a linked worktree of the project", () => {
  test("is bound by the run's deadline", () => {
    startRun(2, { until: inMinutes(-1).toISOString() });
    expect(runModeRefusal({ tool: "Edit", filePath: "a.ts" }, worktree)).toContain(
      "Time box ended at"
    );
    expect(launch("t1", { isolation: "worktree" }, worktree)).toContain(
      "Time box ended at"
    );
  });

  test("is told at the deadline to hand back, not to close the main agent's run", () => {
    startRun(2, { until: inMinutes(-1).toISOString(), report: "report.md" });
    const edit = { tool_name: "Edit", tool_input: { file_path: "a.ts" } };
    const told = (by: object) => decideRefusal({ ...edit, ...by }, worktree)?.message;

    expect(told({ agent_id: "a1" })).toContain("hand back");
    expect(told({ agent_id: "a1" })).not.toContain("pal cli unattended done");
    expect(told({})).toContain("Then run `pal cli unattended done`");
  });

  test("may not ask, and may still work before the deadline", () => {
    startRun(2);
    expect(runModeRefusal({ tool: "AskUserQuestion" }, worktree)).toContain(
      "nobody can answer"
    );
    expect(runModeRefusal({ tool: "Bash", command: "bun test" }, worktree)).toBeNull();
  });

  test("takes a slot of the same run when it launches one of its own", () => {
    startRun(1);
    expect(launch("t1", { isolation: "worktree" }, worktree)).toBeNull();
    expect(launch("t2")).toContain(AT_THE_LIMIT);
  });
});
