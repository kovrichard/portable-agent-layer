import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { scopeOf } from "../src/progress/progress-tree";
import { newRun, readRun, writeRun } from "../src/safety/run-mode";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const HOOKS = resolve(import.meta.dir, "../src/hooks");
let repo: string;
let worktree: string;

function git(...args: string[]): void {
  const result = spawnSync("git", ["-C", repo, ...args], { encoding: "utf-8" });
  if (result.status !== 0) throw new Error(result.stderr);
}

beforeEach(() => {
  const dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(dir, "pal");
  repo = resolve(dir, "repo");
  worktree = resolve(repo, ".claude", "worktrees", "agent-1");
  mkdirSync(repo, { recursive: true });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "me@example.com");
  git("config", "user.name", "me");
  git("commit", "-q", "--allow-empty", "-m", "initial");
  git("worktree", "add", "-q", worktree);
});

function startRun(subagents: number): void {
  const until = new Date(Date.now() + 3_600_000);
  writeRun(newRun({ kind: "unattended", scope: scopeOf(repo), until, subagents }));
}

const command = (hook: string, ...flags: string[]) => [
  "bun",
  resolve(HOOKS, `${hook}.ts`),
  "--agent=claude",
  ...flags,
];

function runHook(cwd: string, payload: object, hook: string, ...flags: string[]) {
  const [bin, ...args] = command(hook, ...flags);
  const input = JSON.stringify({ session_id: "night", cwd, ...payload });
  const { env } = process;

  return spawnSync(bin as string, args, { input, cwd, env, encoding: "utf-8" });
}

const launchOf = (callId: string) => ({
  hook_event_name: "PreToolUse",
  tool_name: "Agent",
  tool_use_id: callId,
  tool_input: { description: "d", prompt: "p", isolation: "worktree" },
});

const launch = (callId: string) =>
  runHook(repo, launchOf(callId), "SecurityValidator").stdout;

function launched(callId: string, agentId: string): void {
  const payload = {
    ...launchOf(callId),
    hook_event_name: "PostToolUse",
    tool_response: { status: "async_launched", agentId },
  };
  runHook(repo, payload, "PostToolOrchestrator", "--only=events");
}

const going = (...ids: string[]) => ({
  background_tasks: ids.map((id) => ({ id, type: "subagent", status: "running" })),
});

function mainAgentStops(...stillGoing: string[]): string {
  const transcript = resolve(repo, "..", "transcript.jsonl");
  writeFileSync(transcript, JSON.stringify({ type: "user", message: { content: "go" } }));
  const payload = {
    hook_event_name: "Stop",
    transcript_path: transcript,
    last_assistant_message: "Waiting for the subagent.",
    ...going(...stillGoing),
  };

  return runHook(repo, payload, "StopOrchestrator").stdout;
}

const subagentStops = (agentId: string) =>
  runHook(
    worktree,
    { hook_event_name: "SubagentStop", agent_id: agentId, ...going(agentId) },
    "SubagentStop"
  );

describe("launches made in one message, each with its own hook process", () => {
  test("never take more slots than the run allows", async () => {
    startRun(2);
    const attempts = Array.from({ length: 6 }, (_, i) => {
      const input = new Blob([JSON.stringify(launchOf(`t${i}`))]);
      const proc = Bun.spawn(command("SecurityValidator"), {
        cwd: repo,
        env: process.env,
        stdin: input,
        stdout: "pipe",
      });

      return new Response(proc.stdout).text();
    });
    const replies = await Promise.all(attempts);

    expect(replies.filter((reply) => reply === "")).toHaveLength(2);
    expect(replies.filter((reply) => reply.includes("2 of 2"))).toHaveLength(4);
  });
});

describe("a subagent's life under an unattended run", () => {
  test("the main agent may end its turn meanwhile, and the slot is free at the end", () => {
    startRun(1);
    expect(launch("t1")).toBe("");
    launched("t1", "a1");

    expect(mainAgentStops("a1")).not.toContain('"decision":"block"');
    expect(readRun(scopeOf(repo))?.stopBlocks).toBe(0);
    expect(launch("t2")).toContain("1 of 1 subagents");

    subagentStops("a1");
    expect(launch("t3")).toBe("");
    expect(mainAgentStops()).toContain('"decision":"block"');
  });

  test("a launch that failed gives its slot back through the hook after it", () => {
    startRun(1);
    launch("t1");
    const failed = { ...launchOf("t1"), hook_event_name: "PostToolUseFailure" };
    runHook(repo, failed, "PostToolOrchestrator", "--only=events");

    expect(launch("t2")).toBe("");
  });

  test("the run binds it in the worktree git made for it", () => {
    const question = {
      hook_event_name: "PreToolUse",
      agent_id: "a1",
      tool_name: "AskUserQuestion",
      tool_input: {},
    };
    const asks = () => runHook(worktree, question, "SecurityValidator").stdout;

    expect(asks()).toBe("");
    startRun(1);
    expect(asks()).toContain("nobody can answer");
  });

  test("the run never holds the subagent itself when it finishes", () => {
    startRun(1);
    const stop = subagentStops("a1");

    expect(stop.status).toBe(0);
    expect(stop.stdout).toBe("");
    expect(readRun(scopeOf(worktree))?.stopBlocks).toBe(0);
  });
});
