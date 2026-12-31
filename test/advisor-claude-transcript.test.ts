import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CallNumbers,
  claudeEntries,
  claudeLineEntries,
  claudeSessionId,
  claudeTranscriptPath,
} from "../src/targets/claude/session-transcript";
import { freshTestDir } from "./lib/test-home";

const line = (value: unknown) => JSON.stringify(value);
const assistant = (...content: unknown[]) =>
  line({ type: "assistant", message: { content } });
const user = (content: unknown) => line({ type: "user", message: { content } });

beforeEach(() => {
  delete process.env.PAL_CLAUDE_DIR;
});

describe("claudeLineEntries", () => {
  test("pairs parallel results with their calls by number", () => {
    const calls = new CallNumbers();
    const lines = [
      assistant(
        { type: "tool_use", id: "a", name: "Read", input: { file_path: "x" } },
        { type: "tool_use", id: "b", name: "Grep", input: { pattern: "y" } }
      ),
      user([
        { type: "tool_result", tool_use_id: "b", content: "grep out" },
        { type: "tool_result", tool_use_id: "a", content: "read out", is_error: true },
      ]),
    ];
    const texts = lines
      .flatMap((raw) => claudeLineEntries(raw, calls))
      .map((e) => e.text);

    expect(texts).toEqual([
      '#1 Read {"file_path":"x"}',
      '#2 Grep {"pattern":"y"}',
      "of #2\ngrep out",
      "of #1 [error]\nread out",
    ]);
  });

  const resultKind = (content: string) =>
    claudeLineEntries(user([{ type: "tool_result", tool_use_id: "c", content }]))[0]
      ?.kind;

  test("an earlier advice is found by its printed header, whatever ran it", () => {
    expect(resultKind("Advisor (m-1) read 115 entries (21 shortened):\n\ndo X")).toBe(
      "advice"
    );
    expect(resultKind("Advisor read 3 entries:\n\ndo X\n\nreal\t0m31.1s\nexit=0")).toBe(
      "advice"
    );
  });

  test("output that only mentions pal cli advise is a plain result", () => {
    expect(
      resultKind("[feat/advisor 193f0d2] feat(advisor): pal cli advise reviews")
    ).toBe("tool_result");
  });

  test("says the native advisor's encrypted result cannot be read", () => {
    const calls = new CallNumbers();
    const entries = claudeLineEntries(
      assistant(
        { type: "server_tool_use", id: "s", name: "advisor", input: {} },
        {
          type: "advisor_tool_result",
          tool_use_id: "s",
          content: { encrypted_content: "x" },
        }
      ),
      calls
    );

    expect(entries[1]?.kind).toBe("advice");
    expect(entries[1]?.text).toContain("encrypted");
  });

  test("reads hook context given as a list of strings", () => {
    const [entry] = claudeLineEntries(
      line({
        type: "attachment",
        attachment: {
          type: "hook_additional_context",
          hookName: "PostToolUse:Bash",
          content: ["Git state: clean"],
        },
      })
    );

    expect(entry).toEqual({
      kind: "context",
      text: "PostToolUse:Bash: Git state: clean",
    });
  });

  test("labels a compaction summary and skips subagent lines", () => {
    const summary = line({
      type: "user",
      isCompactSummary: true,
      message: { content: "so far" },
    });
    const sidechain = line({
      type: "user",
      isSidechain: true,
      message: { content: "sub" },
    });

    expect(claudeLineEntries(summary)[0]?.text).toBe("[compaction summary]\nso far");
    expect(claudeLineEntries(sidechain)).toEqual([]);
  });

  test("ignores unparsable and unrelated lines", () => {
    expect(claudeLineEntries("{not json")).toEqual([]);
    expect(claudeLineEntries(line({ type: "api-request" }))).toEqual([]);
  });
});

describe("session lookup", () => {
  test("the session id comes from CLAUDE_CODE_SESSION_ID", () => {
    expect(claudeSessionId({ CLAUDE_CODE_SESSION_ID: " abc " })).toBe("abc");
    expect(claudeSessionId({})).toBeNull();
  });

  test("finds the session's transcript in any project folder and reads it", async () => {
    const dir = freshTestDir(import.meta.file);
    process.env.PAL_CLAUDE_DIR = dir;
    const folder = resolve(dir, "projects", "-some-project");
    mkdirSync(folder, { recursive: true });
    const path = resolve(folder, "s-1.jsonl");
    writeFileSync(path, `${user("hello")}\n${assistant({ type: "text", text: "hi" })}\n`);

    expect(claudeTranscriptPath("s-1")).toBe(path);
    expect(claudeTranscriptPath("other")).toBeNull();
    expect(await claudeEntries(path)).toEqual([
      { kind: "user", text: "hello" },
      { kind: "assistant", text: "hi" },
    ]);
  });
});
