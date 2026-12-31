import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { subagentBriefRecall } from "../src/context/compact-recall";
import { freshTestDir } from "./lib/test-home";

// Line shapes as Claude Code 2.1.358 writes them to <session>/subagents/agent-<id>.jsonl.

let dir = "";

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  mkdirSync(resolve(dir, "s1", "subagents"), { recursive: true });
});

const userLine = (content: unknown, extra: object = {}) => ({
  type: "user",
  message: { role: "user", content },
  ...extra,
});

function recallFrom(...lines: object[]): Promise<string> {
  writeFileSync(
    resolve(dir, "s1", "subagents", "agent-a1.jsonl"),
    lines.map((line) => JSON.stringify(line)).join("\n"),
    "utf-8"
  );

  return subagentBriefRecall({
    agent_id: "a1",
    transcript_path: resolve(dir, "s1.jsonl"),
  });
}

describe("the brief a compacted subagent gets back", () => {
  test("is the message it was started with, not the summary or a later one", async () => {
    const out = await recallFrom(
      { type: "attachment", attachment: { type: "skill_listing" } },
      userLine("check ports 8080 and 9090"),
      { type: "assistant", message: { role: "assistant", content: "on it" } },
      { type: "system", subtype: "compact_boundary" },
      userLine("This session is being continued", { isCompactSummary: true })
    );

    expect(out).toContain("check ports 8080 and 9090");
    expect(out).not.toContain("This session is being continued");
    expect(out).toStartWith("<system-reminder>");
    expect(out).toEndWith("</system-reminder>");
  });

  test("is a fork's own task, which follows a tool result in the same message", async () => {
    const out = await recallFrom(
      { type: "fork-context-ref", agentId: "a1", parentSessionId: "s1" },
      { type: "assistant", message: { role: "assistant", content: [] } },
      userLine([
        { type: "tool_result", tool_use_id: "t1", content: "Fork started" },
        { type: "text", text: "You are a worker fork. Audit the lockfile." },
      ])
    );

    expect(out).toContain("Audit the lockfile.");
    expect(out).not.toContain("Fork started");
  });

  test("says it is not a new request, so finished work is not started over", async () => {
    expect(await recallFrom(userLine("do it"))).toContain("not a new request");
  });

  test("stays under Claude Code's 10,000 characters, saying how much was cut", async () => {
    const out = await recallFrom(userLine("x".repeat(20_000)));

    expect(out.length).toBeLessThan(10_000);
    expect(out).toContain("[... truncated 11300 chars]");
  });
});

describe("no brief is given back", () => {
  test("when the start of the transcript holds none, however much follows", async () => {
    const out = await recallFrom(
      { type: "attachment", attachment: { type: "file", content: "x".repeat(300_000) } },
      userLine("too far in to look for")
    );

    expect(out).toBe("");
  });

  test("when the subagent has no transcript where one is kept", async () => {
    const transcriptPath = resolve(dir, "s2.jsonl");

    expect(
      await subagentBriefRecall({ agent_id: "a1", transcript_path: transcriptPath })
    ).toBe("");
  });

  test("for an id that would lead out of the session's folder", async () => {
    writeFileSync(
      resolve(dir, "outside.jsonl"),
      JSON.stringify(userLine("another session's words"))
    );

    expect(
      await subagentBriefRecall({
        agent_id: "x/../../../outside",
        transcript_path: resolve(dir, "s1.jsonl"),
      })
    ).toBe("");
  });

  test("without an agent id or a transcript path to find it by", async () => {
    await recallFrom(userLine("a brief nobody can be matched to"));

    expect(await subagentBriefRecall({ transcript_path: resolve(dir, "s1.jsonl") })).toBe(
      ""
    );
    expect(await subagentBriefRecall({ agent_id: "a1" })).toBe("");
    expect(await subagentBriefRecall(null)).toBe("");
  });
});
