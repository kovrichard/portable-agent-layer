import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  compactRecall,
  type SavedExchange,
  subagentBriefRecall,
} from "../src/context/compact-recall";
import { hookTextLimit } from "../src/core/agent";
import type { RunRecall } from "../src/safety/run-mode-gate";
import { freshTestDir } from "./lib/test-home";

// Claude Code swaps a hook's text for a 2,000-character preview once it is over
// 10,000, so a recall that is a little too long is a recall that is lost.

const LIMIT = 10_000;
const COMMAND = "pal cli unattended status";

const logOf = (count: number, size = 200) =>
  Array.from({ length: count }, (_, i) => `  - 02:00 entry-${i} ${"x".repeat(size)}`);

const runOf = (over: Partial<RunRecall> = {}): RunRecall => ({
  orders: "Unattended until 06:00.\nRules:\n  1. never ask\nTasks:\n  1. fix the parser",
  history: [],
  command: COMMAND,
  ...over,
});

const exchangeOf = (over: Partial<SavedExchange> = {}): SavedExchange => ({
  sessionId: "s1",
  timestamp: "2027-01-01T00:00:00.000Z",
  trigger: "auto",
  customInstructions: null,
  userMessage: "what broke",
  assistantMessage: "the budget arithmetic",
  ...over,
});

const kept = (text: string, count: number) =>
  Array.from({ length: count }, (_, i) => i).filter((i) => text.includes(`entry-${i} `));

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

describe("what comes first", () => {
  test("the run's orders, then the exchange, then the log", () => {
    const text = compactRecall(runOf({ history: logOf(2) }), exchangeOf(), LIMIT);
    const at = ["fix the parser", "what broke", "entry-0", "entry-1"].map((part) =>
      text.indexOf(part)
    );

    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  test("nothing is said to be missing when everything fits", () => {
    const text = compactRecall(runOf({ history: logOf(2) }), exchangeOf(), LIMIT);

    expect(text).not.toContain("Left out");
    expect(text).not.toContain(COMMAND);
  });

  test("no run and no exchange is an empty text", () => {
    expect(compactRecall(null, null, LIMIT)).toBe("");
  });
});

describe("a log too long for the limit", () => {
  const text = compactRecall(runOf({ history: logOf(80) }), exchangeOf(), LIMIT);

  test("loses its oldest entries, and keeps as many of the newest as fit", () => {
    const entries = kept(text, 80);

    expect(text.length).toBeLessThanOrEqual(LIMIT);
    expect(entries.at(-1)).toBe(79);
    expect(entries).toEqual(entries.map((_, i) => 80 - entries.length + i));
    expect(text.length).toBeGreaterThan(LIMIT - 500);
  });

  test("keeps every entry it shows whole", () => {
    for (const i of kept(text, 80)) expect(text).toContain(logOf(80)[i]);
  });

  test("says how many entries are missing and which command shows them", () => {
    const missing = 80 - kept(text, 80).length;

    expect(text).toContain(`the oldest ${missing} of the run's 80 log entries`);
    expect(text).toContain(`\`${COMMAND}\``);
  });

  test("gives way before a word of the exchange is cut", () => {
    const long = exchangeOf({
      userMessage: "u".repeat(3_000),
      assistantMessage: "a".repeat(5_000),
    });
    const full = compactRecall(runOf({ history: logOf(80) }), long, LIMIT);

    expect(full).toContain("u".repeat(3_000));
    expect(full).toContain("a".repeat(5_000));
    expect(full).not.toContain("truncated");
    expect(full.length).toBeLessThanOrEqual(LIMIT);
  });
});

describe("an exchange that does not fit beside the run's orders", () => {
  const orders = `Rules:\n${Array.from({ length: 40 }, (_, i) => `  ${i}. ${"r".repeat(95)}`).join("\n")}`;
  const long = exchangeOf({
    userMessage: "u".repeat(20_000),
    assistantMessage: "a".repeat(20_000),
  });

  test("is shortened, while the orders stay whole", () => {
    const text = compactRecall(runOf({ orders, history: logOf(3) }), long, LIMIT);

    expect(text.length).toBeLessThanOrEqual(LIMIT);
    expect(text).toContain(orders);
    expect(text).toContain("truncated");
    expect(text).toContain("the rest of the last exchange");
  });

  test("leaves room for the newest log entry, which says where the run stands", () => {
    const text = compactRecall(runOf({ history: logOf(62) }), long, LIMIT);

    expect(text.length).toBeLessThanOrEqual(LIMIT);
    expect(kept(text, 62).at(-1)).toBe(61);
    expect(text).toContain("of the run's 62 log entries");
    expect(text).toContain("a".repeat(4_000));
  });

  test("takes only part of a newest entry that is long", () => {
    const history = [`  - 03:00 newest ${"n".repeat(30_000)}`];
    const text = compactRecall(runOf({ history }), long, LIMIT);

    expect(text.length).toBeLessThanOrEqual(LIMIT);
    expect(text).toContain("03:00 newest nnn");
    expect(text).toContain("a".repeat(4_000));
  });

  test("is left out whole when only its frame would fit, and the saved file is named", () => {
    const tight = `Rules:\n  1. ${"r".repeat(9_300)}`;
    const text = compactRecall(runOf({ orders: tight }), long, LIMIT);

    expect(text.length).toBeLessThanOrEqual(LIMIT);
    expect(text).toContain(tight);
    expect(text).not.toContain("uuu");
    expect(text).toContain("the last exchange");
    expect(text).toContain(join("last-exchange", "s1.json"));
  });
});

test("orders longer than the limit lose whole lines from the end", () => {
  const lines = Array.from({ length: 200 }, (_, i) => `  ${i}. ${"t".repeat(95)}|`);
  const text = compactRecall(runOf({ orders: lines.join("\n") }), exchangeOf(), LIMIT);

  expect(text.length).toBeLessThanOrEqual(LIMIT);
  expect(text).toContain(lines[0] ?? "");
  expect(text.match(/t\n/g)).toBeNull();
  expect(text).toContain("of the run's rules and tasks");
  expect(text).toContain(COMMAND);
});

describe("one part that is far too long by itself", () => {
  test("a log entry is shortened, and the small ones beside it stay", () => {
    const history = [...logOf(5, 50), `  - 03:00 newest ${"n".repeat(30_000)}`];
    const text = compactRecall(runOf({ history }), exchangeOf(), LIMIT);

    expect(text.length).toBeLessThanOrEqual(LIMIT);
    expect(kept(text, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(text).toContain("03:00 newest nnn");
    expect(text).toContain(`part of 1 long log entry (\`${COMMAND}\`)`);
    expect(text).not.toContain("the oldest");
  });

  test("a rule is shortened, and the tasks after it stay", () => {
    const orders = `Rules:\n  1. ${"r".repeat(20_000)}\n  2. never ask\nTasks:\n  1. fix the parser`;
    const text = compactRecall(runOf({ orders }), exchangeOf(), LIMIT);

    expect(text.length).toBeLessThanOrEqual(LIMIT);

    for (const part of ["  1. rrr", "  2. never ask", "  1. fix the parser"])
      expect(text).toContain(part);
    expect(text).toContain(`part of the run's rules and tasks (\`${COMMAND}\`)`);
  });
});

test("an exchange cut by its own cap names the file that holds the rest, for every agent", () => {
  const long = exchangeOf({ assistantMessage: "a".repeat(20_000) });

  for (const limit of [LIMIT, null]) {
    const text = compactRecall(null, long, limit);

    expect(text).toContain("the rest of the last exchange");
    expect(text).toContain(join("last-exchange", "s1.json"));
  }
});

test("fits also as the model gets it, with every reminder tag escaped", () => {
  const tagged = exchangeOf({ assistantMessage: "<system-reminder>".repeat(290) });
  const text = compactRecall(
    runOf({ orders: "r".repeat(3_000), history: logOf(9) }),
    tagged,
    LIMIT
  );
  const escaped = text.replaceAll(/<(?=\/?system-reminder>)/g, "&lt;");

  expect(text).toContain("**Assistant:**\n<system-reminder>");
  expect(escaped.length).toBeLessThanOrEqual(LIMIT);
  expect(escaped.length).toBeGreaterThan(LIMIT - 1_500);
});

test("no mix of sizes goes over the limit", () => {
  const sizes = [0, 1, 300, 3_000, 9_000, 9_700, 9_999, 30_000];
  const lengths = sizes.flatMap((orders) =>
    sizes.flatMap((message) =>
      sizes.map(
        (entry) =>
          compactRecall(
            runOf({ orders: "r".repeat(orders), history: logOf(3, entry) }),
            exchangeOf({
              userMessage: "u".repeat(message),
              assistantMessage: "a".repeat(message),
            }),
            LIMIT
          ).length
      )
    )
  );

  expect(Math.max(...lengths)).toBeLessThanOrEqual(LIMIT);
});

describe("whose limit it is", () => {
  function limitFor(agent: string): number | null {
    process.env.PAL_AGENT = agent;
    const limit = hookTextLimit();
    delete process.env.PAL_AGENT;

    return limit;
  }

  test("Claude Code has one, and the agents that document none have none", () => {
    expect(limitFor("claude")).toBe(LIMIT);

    for (const agent of ["cursor", "codex", "copilot", "opencode", "antigravity"])
      expect(limitFor(agent)).toBeNull();
  });

  test("without a limit nothing is left out", () => {
    const text = compactRecall(runOf({ history: logOf(80) }), exchangeOf(), null);

    expect(kept(text, 80)).toHaveLength(80);
    expect(text).not.toContain("Left out");
  });
});

test("a subagent's brief stays under the limit too", async () => {
  const session = resolve(process.env.PAL_HOME ?? "", "session");
  mkdirSync(resolve(session, "subagents"), { recursive: true });
  writeFileSync(
    resolve(session, "subagents", "agent-a1.jsonl"),
    JSON.stringify({
      type: "user",
      message: { role: "user", content: "b".repeat(50_000) },
    })
  );

  const text = await subagentBriefRecall({
    agent_id: "a1",
    transcript_path: `${session}.jsonl`,
  });

  expect(text).toContain("bbb");
  expect(text.length).toBeLessThanOrEqual(LIMIT);
});
