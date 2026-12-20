import { beforeEach, describe, expect, test } from "bun:test";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { parseLines } from "../src/bronze/events";
import { agentDirOverrides } from "../src/core/paths";
import { reload } from "../src/core/settings";
import { collectEvents } from "../src/tools/lib/collectors";
import { collectClaude } from "../src/tools/lib/collectors/claude";
import { writeCursor } from "../src/tools/lib/collectors/cursors";
import { removeOnceReleased } from "./lib/remove-once-released";
import { freshTestDir } from "./lib/test-home";

// Line shape from Claude Code transcripts: one line per content block, each
// repeating the message's usage, tool results written between them.

let home: string;
let projects: string;
let transcript: string;

const LATER = new Date("2099-01-01T00:00:00.000Z");
const NOW = () => new Date();

function streamed(): Record<string, unknown>[] {
  const dir = resolve(home, "records", "bronze", "events");
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl"))
    .flatMap((f) => parseLines<Record<string, unknown>>(resolve(dir, f)))
    .filter((e) => e.type === "model_call");
}

function block(id: string, output: number, extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    type: "assistant",
    timestamp: "2026-10-12T10:00:00.000Z",
    sessionId: "ses-1",
    cwd: home,
    isSidechain: false,
    effort: "medium",
    entrypoint: "cli",
    version: "2.1.353",
    requestedModel: "claude-opus-5-5",
    thinkingDurationMs: 1200,
    message: {
      id,
      model: "claude-opus-5-5",
      stop_reason: "tool_use",
      usage: {
        input_tokens: 4,
        output_tokens: output,
        cache_read_input_tokens: 900,
        cache_creation: { ephemeral_5m_input_tokens: 30, ephemeral_1h_input_tokens: 7 },
        output_tokens_details: { thinking_tokens: 50 },
        server_tool_use: { web_search_requests: 1, web_fetch_requests: 2 },
        service_tier: "standard",
        speed: "standard",
      },
    },
    ...extra,
  });
}

const toolResult = JSON.stringify({ type: "user", message: { content: [] } });

function write(...lines: string[]) {
  appendFileSync(transcript, `${lines.join("\n")}\n`);
}

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  process.env.PAL_AGENT = "codex";
  projects = resolve(home, "claude", "projects");
  mkdirSync(resolve(projects, "-repo"), { recursive: true });
  transcript = resolve(projects, "-repo", "s.jsonl");
  mkdirSync(resolve(home, "memory"), { recursive: true });
  reload();
});

describe("a forked session's copy of earlier calls (#375)", () => {
  test("is not logged a second time", async () => {
    write(block("msg_1", 818), block("msg_2", 40));
    await collectClaude(projects, LATER);
    writeFileSync(
      resolve(projects, "-repo", "fork.jsonl"),
      `${[block("msg_1", 818, { sessionId: "ses-fork" }), block("msg_3", 5, { sessionId: "ses-fork" })].join("\n")}\n`
    );

    await collectClaude(projects, LATER);

    expect(streamed().map((call) => call.outputTokens)).toEqual([818, 40, 5]);
  });
});

describe("a subagent transcript copied into other sessions' folders (#375)", () => {
  function subagentIn(session: string): void {
    const dir = resolve(projects, "-repo", session, "subagents");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      resolve(dir, "agent-a1.jsonl"),
      `${[block("msg_1", 818, { isSidechain: true }), block("msg_2", 40, { isSidechain: true })].join("\n")}\n`
    );
  }

  test("is logged once, whether the copies arrive in one run or later", async () => {
    subagentIn("ses-1");
    subagentIn("ses-2");
    subagentIn("ses-3");
    await collectClaude(projects, LATER);
    subagentIn("ses-4");
    subagentIn("ses-5");

    await collectClaude(projects, LATER);

    expect(streamed().map((call) => call.outputTokens)).toEqual([818, 40]);
  });

  test("a call an older version logged under a random id is not logged again", async () => {
    write(block("msg_1", 818));
    await collectClaude(projects, LATER);
    writeCursor("claude", {});
    appendFileSync(
      resolve(home, "records", "bronze", "events", "2026-10.jsonl"),
      '{"type":"model_call", half\n'
    );

    await collectClaude(projects, LATER);

    expect(streamed()).toHaveLength(1);
  });

  test("two different calls in the same millisecond are both logged", async () => {
    write(block("msg_1", 818), block("msg_2", 819));

    await collectClaude(projects, LATER);

    expect(streamed().map((call) => call.outputTokens)).toEqual([818, 819]);
  });
});

describe("collecting Claude Code's model calls", () => {
  test("a message is one model_call, at the usage of its last line", async () => {
    write(block("msg_1", 3), toolResult, block("msg_1", 818), block("msg_2", 40));
    expect(await collectClaude(projects, LATER)).toBe(2);
    const [first] = streamed();
    expect(first).toMatchObject({
      ts: "2026-10-12T10:00:00.000Z",
      session: "ses-1",
      runtime: "claude",
      model: "claude-opus-5-5",
      requestedModel: "claude-opus-5-5",
      inputTokens: 4,
      outputTokens: 818,
      cacheWrite5m: 30,
      cacheWrite1h: 7,
      cacheRead: 900,
      thinkingTokens: 50,
      thinkingMs: 1200,
      webSearches: 1,
      webFetches: 2,
      serviceTier: "standard",
      speed: "standard",
      effort: "medium",
      stopReason: "tool_use",
      entrypoint: "cli",
      agentVersion: "2.1.353",
      sidechain: false,
    });
  });

  test("a call collected with no billing source is billed as unknown, not left blank", async () => {
    write(block("msg_1", 3));
    await collectClaude(projects, LATER);
    expect(streamed()).toEqual([
      expect.objectContaining({ billing: "unknown", plan: null, extraUsage: null }),
    ]);
  });

  test("a second run emits nothing the first one did", async () => {
    write(block("msg_1", 10), block("msg_2", 20));
    await collectClaude(projects, LATER);
    expect(await collectClaude(projects, LATER)).toBe(0);
    expect(streamed()).toHaveLength(2);
  });

  test("only what was appended since the last run is emitted", async () => {
    write(block("msg_1", 10));
    await collectClaude(projects, LATER);
    write(block("msg_2", 20));
    expect(await collectClaude(projects, LATER)).toBe(1);
    expect(streamed().map((e) => e.outputTokens)).toEqual([10, 20]);
  });

  test("the newest message of a file still being written waits for the next run", async () => {
    write(block("msg_1", 10), block("msg_2", 3));
    expect(await collectClaude(projects, NOW())).toBe(1);
    write(toolResult, block("msg_2", 500), block("msg_3", 7));
    expect(await collectClaude(projects, NOW())).toBe(1);
    expect(await collectClaude(projects, LATER)).toBe(1);
    expect(streamed().map((e) => e.outputTokens)).toEqual([10, 500, 7]);
  });

  test("a line without usage or without a model is not a call", async () => {
    write(
      toolResult,
      JSON.stringify({ type: "assistant", message: { usage: {} } }),
      "{bad"
    );
    expect(await collectClaude(projects, LATER)).toBe(0);
  });

  test("the cursor is kept per source in this machine's state", async () => {
    write(block("msg_1", 10));
    await collectClaude(projects, LATER);
    const cursors = JSON.parse(
      readFileSync(resolve(home, "state", "collector-cursors.json"), "utf-8")
    );
    expect(cursors.claude["-repo/s.jsonl"]).toBe(readFileSync(transcript).length);
  });
});

describe("a message that consulted the advisor", () => {
  function advised(): string {
    const line = JSON.parse(block("msg_1", 476));
    line.message.usage.iterations = [
      { type: "message", input_tokens: 2, output_tokens: 220 },
      {
        type: "advisor_message",
        model: "claude-fable-5-2",
        input_tokens: 71555,
        output_tokens: 1918,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
      { type: "message", input_tokens: 2, output_tokens: 256 },
    ];

    return JSON.stringify(line);
  }

  test("logs the advisor's tokens as their own call on the advisor's model", async () => {
    write(advised());

    await collectClaude(projects, LATER);

    expect(
      streamed().map(({ model, inputTokens, outputTokens, advisor }) => ({
        model,
        inputTokens,
        outputTokens,
        advisor,
      }))
    ).toEqual([
      { model: "claude-opus-5-5", inputTokens: 4, outputTokens: 476, advisor: undefined },
      {
        model: "claude-fable-5-2",
        inputTokens: 71555,
        outputTokens: 1918,
        advisor: true,
      },
    ]);
  });

  test("the advisor's call carries the agent version of the message that consulted it", async () => {
    write(advised());

    await collectClaude(projects, LATER);

    expect(streamed().map((call) => call.agentVersion)).toEqual(["2.1.353", "2.1.353"]);
  });

  test("logs the advisor's call once across runs", async () => {
    write(advised());
    await collectClaude(projects, LATER);
    writeCursor("claude", {});

    await collectClaude(projects, LATER);

    expect(streamed()).toHaveLength(2);
  });
});

describe("collecting every source", () => {
  test("a source that fails is reported and the others still collect", async () => {
    const overrides = [...agentDirOverrides().map(({ env }) => env), "XDG_DATA_HOME"];

    for (const env of overrides) process.env[env] = resolve(home, env);
    process.env.PAL_CLAUDE_DIR = resolve(home, "claude");
    mkdirSync(resolve(home, "XDG_DATA_HOME", "opencode", "opencode.db"), {
      recursive: true,
    });
    write(block("msg_1", 10), block("msg_2", 20));

    try {
      expect(await collectEvents()).toEqual({
        claude: 1,
        "claude-denials": 0,
        opencode: "failed",
        codex: 0,
        copilot: 0,
        antigravity: 0,
        machines: 1,
      });
    } finally {
      for (const env of overrides) delete process.env[env];
    }
  });
});

describe("a transcript Claude Code deleted", () => {
  let copies: string;

  function preserve(...lines: string[]) {
    mkdirSync(resolve(copies, "-repo"), { recursive: true });
    writeFileSync(
      resolve(copies, "-repo", "s.jsonl.gz"),
      Bun.gzipSync(Buffer.from(`${lines.join("\n")}\n`))
    );
  }

  beforeEach(() => {
    copies = resolve(home, "memory", "content", "claude");
  });

  test("is read on from PAL's copy where the cursor stopped, once", async () => {
    write(block("msg_1", 10));
    expect(await collectClaude(projects, LATER, undefined, copies)).toBe(1);
    preserve(block("msg_1", 10), block("msg_2", 20));
    removeOnceReleased(transcript);
    expect(await collectClaude(projects, LATER, undefined, copies)).toBe(1);
    expect(await collectClaude(projects, LATER, undefined, copies)).toBe(0);
    expect(streamed().map((e) => e.outputTokens)).toEqual([10, 20]);
  });

  test("pal cli events collect reads PAL's copies too", async () => {
    const overrides = [...agentDirOverrides().map(({ env }) => env), "XDG_DATA_HOME"];

    for (const env of overrides) process.env[env] = resolve(home, env);
    process.env.PAL_CLAUDE_DIR = resolve(home, "claude");
    preserve(block("msg_1", 10), block("msg_2", 20));

    try {
      expect(await collectEvents()).toMatchObject({ claude: 2 });
    } finally {
      for (const env of overrides) delete process.env[env];
    }
  });

  test("still on disk, it is read from the original, not the copy", async () => {
    write(block("msg_1", 10));
    preserve(block("msg_1", 10), block("msg_2", 20));
    expect(await collectClaude(projects, LATER, undefined, copies)).toBe(1);
  });
});
