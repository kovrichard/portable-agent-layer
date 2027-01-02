import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent } from "../src/bronze/events";
import { turnsSince } from "../src/opinions/interaction";
import { loggedReplies } from "../src/silver/replies";
import { run } from "../src/tools/agent/interaction";
import { freshTestDir } from "./lib/test-home";

let TEST_HOME: string;

function eventsDir(): string {
  return resolve(TEST_HOME, "memory", "signals", "interaction");
}

function writeMonth(file: string, timestamps: string[]) {
  const lines = timestamps.map((ts) => JSON.stringify({ ts, session: "s1", words: 3 }));
  writeFileSync(resolve(eventsDir(), file), `${lines.join("\n")}\n`);
}

async function printed(argv: string[]): Promise<string> {
  const log = spyOn(console, "log").mockImplementation(() => {});

  try {
    await run(argv);

    return log.mock.calls.map((c) => c.join(" ")).join("\n");
  } finally {
    log.mockRestore();
  }
}

beforeEach(() => {
  TEST_HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = TEST_HOME;
  mkdirSync(eventsDir(), { recursive: true });
});

describe("reading turns back", () => {
  test("returns only turns since the date, across month files, in order", () => {
    writeMonth("2026-08.jsonl", ["2026-08-30T10:00:00.000Z"]);
    writeMonth("2026-09.jsonl", ["2026-09-10T10:00:00.000Z", "2026-09-20T10:00:00.000Z"]);
    writeMonth("2026-10.jsonl", ["2026-10-01T10:00:00.000Z"]);
    writeFileSync(resolve(eventsDir(), "notes.txt"), "not events");

    expect(turnsSince(new Date("2026-09-15T00:00:00Z")).map((e) => e.ts)).toEqual([
      "2026-09-20T10:00:00.000Z",
      "2026-10-01T10:00:00.000Z",
    ]);
  });

  test("merges the older turn files with turns in the event log, in time order", () => {
    writeMonth("2026-09.jsonl", ["2026-09-20T10:00:00.000Z"]);
    appendEvent("turn", { words: 3 }, { ts: "2026-09-21T10:00:00.000Z", session: "s2" });
    appendEvent("turn", { words: 3 }, { ts: "2026-09-19T10:00:00.000Z", session: "s2" });

    expect(turnsSince(new Date("2026-09-15T00:00:00Z")).map((e) => e.ts)).toEqual([
      "2026-09-19T10:00:00.000Z",
      "2026-09-20T10:00:00.000Z",
      "2026-09-21T10:00:00.000Z",
    ]);
  });
});

test("the replies silver table keeps whether a reply ended with the closing line", () => {
  appendEvent(
    "reply",
    { turn: "t1", closingLine: true, words: 3 },
    { id: "r1", ts: "2026-09-21T10:00:00.000Z", session: "s1", project: "shop" }
  );

  expect(loggedReplies(new Date("2026-09-01T00:00:00Z")) as object[]).toEqual([
    {
      id: "r1",
      ts: "2026-09-21T10:00:00.000Z",
      type: "reply",
      turn: "t1",
      closingLine: true,
      session: "s1",
      project: "shop",
    },
  ]);
});

describe("pal cli interaction", () => {
  test("report prints the summary of recent turns", async () => {
    writeMonth(`${new Date().toISOString().slice(0, 7)}.jsonl`, [
      new Date().toISOString(),
    ]);

    expect(await printed(["report", "--days", "2"])).toStartWith(
      "Interaction report, last 2 days\nTurns: 1 in 1 session"
    );
  });

  test("report prints how many replies ended with the closing line", async () => {
    const ts = new Date().toISOString();
    appendEvent("turn", { words: 3 }, { ts, session: "s1" });
    appendEvent("reply", { closingLine: true }, { ts, session: "s1" });
    appendEvent("reply", { closingLine: false }, { ts, session: "s1" });

    expect(await printed(["report"])).toContain(
      "\nClosing line: at the end of 1 of 2 replies (50%)"
    );
  });

  test("report says so when nothing was measured", async () => {
    expect(await printed(["report"])).toBe("No measured turns in the last 7 days.");
  });

  test.each([
    [[], "Usage: pal cli interaction <command>"],
    [["report", "--help"], "Usage: pal cli interaction report [options]"],
  ])("prints help for %p", async (argv, usage) => {
    expect(await printed(argv)).toContain(usage);
  });

  test("a day count that is not positive fails with the report's usage", async () => {
    const error = spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(await run(["report", "--days", "0"])).toBe(1);
      expect(error.mock.calls.join("\n")).toContain(
        "error: --days must be a positive number"
      );
    } finally {
      error.mockRestore();
    }
  });
});
