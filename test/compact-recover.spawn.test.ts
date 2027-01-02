import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { scopeOf } from "../src/progress/progress-tree";
import { newRun, writeRun } from "../src/safety/run-mode";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

// Issue #552. Payloads as Claude Code 2.1.358 sends them: a compacted subagent's
// hooks carry the main session's id and transcript, and an agent_id of their own.

const SUBAGENT = { agent_id: "a990c43302a0913c4", agent_type: "general-purpose" };

let sandbox = "";

beforeEach(() => {
  sandbox = freshTestDir(import.meta.file);
});

function runHook(hook: string, payload: object): string {
  const script = resolve(import.meta.dir, "../src/hooks", hook);
  const result = spawnSync("bun", ["run", script, "--agent=claude"], {
    cwd: sandbox,
    env: {
      ...process.env,
      PAL_HOME: resolve(sandbox, "home"),
      PAL_CURSOR_DIR: resolve(sandbox, "cursor"),
    },
    input: JSON.stringify(payload),
    encoding: "utf-8",
    timeout: 60000,
  });
  expect(result.status).toBe(0);

  return result.stdout;
}

function writeTranscript(session: string, question = `question of ${session}`): string {
  const file = resolve(sandbox, `${session}.jsonl`);
  const lines = [
    { type: "user", message: { role: "user", content: question } },
    {
      type: "assistant",
      message: {
        role: "assistant",
        content: [{ type: "text", text: `answer of ${session}` }],
      },
    },
  ];
  writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n"), "utf-8");

  return file;
}

function beforeCompaction(session: string, extra: object = {}, question?: string): void {
  runHook("PreCompactPersist.ts", {
    session_id: session,
    transcript_path: writeTranscript(session, question),
    hook_event_name: "PreCompact",
    trigger: "auto",
    ...extra,
  });
}

function afterCompaction(session: string, extra: object = {}): string {
  return runHook("CompactRecover.ts", {
    session_id: session,
    hook_event_name: "SessionStart",
    source: "compact",
    ...extra,
  });
}

const savedFile = (session: string) =>
  resolve(sandbox, "home", "state", "last-exchange", `${session}.json`);

describe("what a compacted session gets back", () => {
  test("its own exchange, though another session saved one later", () => {
    beforeCompaction("session-a");
    beforeCompaction("session-b");

    expect(afterCompaction("session-a")).toContain("question of session-a");
  });

  test("its own exchange again when it is compacted twice in one turn", () => {
    beforeCompaction("session-a");
    beforeCompaction("session-b");
    afterCompaction("session-a");

    expect(afterCompaction("session-a")).toContain("question of session-a");
  });

  test("nothing when only another session saved one", () => {
    beforeCompaction("session-b");

    expect(afterCompaction("session-a")).toBe("");
  });
});

const LONGEST_TEXT_CLAUDE_CODE_SHOWS = 10_000;

describe("what a session gets back in the middle of a long run", () => {
  test("the run's rules, its exchange and the newest log entries, under Claude Code's limit", () => {
    process.env.PAL_HOME = resolve(sandbox, "home");
    beforeCompaction("session-a");
    const now = new Date();
    const log = Array.from({ length: 90 }, (_, i) => ({
      at: now.toISOString(),
      entry: `step-${i} ${"x".repeat(150)}`,
    }));
    const until = new Date(now.getTime() + 3_600_000);
    writeRun({
      ...newRun({ kind: "unattended", scope: scopeOf(sandbox), until, now }),
      rules: ["never ask"],
      log,
    });

    const text = afterCompaction("session-a");

    for (const part of ["never ask", "question of session-a", "step-89 "])
      expect(text).toContain(part);
    expect(text).not.toContain("step-0 ");
    expect(text).toContain("`pal cli unattended status`");
    expect(text.length).toBeLessThanOrEqual(LONGEST_TEXT_CLAUDE_CODE_SHOWS);
  });
});

function writeBrief(session: string, brief: string): void {
  const dir = resolve(sandbox, session, "subagents");
  mkdirSync(dir, { recursive: true });
  const line = { type: "user", message: { role: "user", content: brief } };
  writeFileSync(
    resolve(dir, `agent-${SUBAGENT.agent_id}.jsonl`),
    JSON.stringify(line),
    "utf-8"
  );
}

const asSubagentOf = (session: string) => ({
  ...SUBAGENT,
  transcript_path: resolve(sandbox, `${session}.jsonl`),
});

describe("what a compacted subagent gets back", () => {
  test("its own brief and nothing of the main session's", () => {
    beforeCompaction("session-a");
    writeBrief("session-a", "review src/a.ts and report line numbers");

    const out = afterCompaction("session-a", asSubagentOf("session-a"));
    expect(out).toContain("review src/a.ts and report line numbers");
    expect(out).not.toContain("question of session-a");
  });

  test("nothing without a transcript of its own, and the main session still gets its exchange", () => {
    beforeCompaction("session-a");

    expect(afterCompaction("session-a", asSubagentOf("session-a"))).toBe("");
    expect(afterCompaction("session-a")).toContain("question of session-a");
  });
});

describe("what is saved before a compaction", () => {
  test("nothing for a subagent, whose transcript path is the main session's", () => {
    beforeCompaction("session-a", SUBAGENT);

    expect(existsSync(savedFile("session-a"))).toBe(false);
  });

  test("nothing new when the turn's end already saved this session's exchange", () => {
    beforeCompaction("session-a");
    beforeCompaction("session-b");
    beforeCompaction("session-a", { trigger: "manual" }, "/compact");

    expect(afterCompaction("session-a")).toContain("question of session-a");
  });
});
