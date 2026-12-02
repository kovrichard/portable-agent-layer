import { beforeEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { EVENT_FIELDS } from "../src/bronze/event-fields";
import {
  admittedFields,
  appendEvent,
  EVENT_SCHEMA_VERSION,
  eventsInMonth,
  eventsSince,
} from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { removeOnceReleased } from "./lib/remove-once-released";
import { freshTestDir } from "./lib/test-home";

let home: string;

function setSettings(data: Record<string, unknown>) {
  writeFileSync(resolve(home, "memory", "pal-settings.json"), JSON.stringify(data));
  reload();
}

/** A shared runner can stall one append for hundreds of ms; the median ignores such a stall, a mean does not. */
function medianAppendMs(runs: number): number {
  const costs = Array.from({ length: runs }, (_, words) => {
    const start = performance.now();
    appendEvent("turn", { words }, {});

    return performance.now() - start;
  });

  return costs.sort((a, b) => a - b)[Math.floor(runs / 2)] ?? Number.POSITIVE_INFINITY;
}

function streamLines(month: string): Record<string, unknown>[] {
  const file = resolve(home, "records", "bronze", "events", `${month}.jsonl`);
  if (!existsSync(file)) return [];

  return readFileSync(file, "utf-8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
}

const SEPTEMBER = new Date("2026-09-01T00:00:00Z");

const septemberFile = () => resolve(home, "records", "bronze", "events", "2026-09.jsonl");

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  process.env.PAL_AGENT = "claude";
  delete process.env.PAL_CHANNEL;
  delete process.env.PAL_CHANNEL_FILE;
  mkdirSync(resolve(home, "memory"), { recursive: true });
  setSettings({});
});

describe("the event envelope", () => {
  test.skipIf(process.platform === "win32")(
    "an event from a process whose folder was removed is kept, with no cwd or project",
    () => {
      const started = process.cwd();
      const gone = resolve(home, "gone");
      mkdirSync(gone);
      process.chdir(gone);
      removeOnceReleased(gone);

      try {
        const id = appendEvent("turn", { words: 1 }, { ts: "2026-09-10T10:00:00.000Z" });

        expect(id).not.toBeNull();
        expect(streamLines("2026-09")).toMatchObject([{ id, cwd: "", project: null }]);
      } finally {
        process.chdir(started);
      }
    }
  );

  test("every event carries version, id, time, type and who and where it came from", () => {
    const id = appendEvent(
      "turn",
      { words: 4 },
      { ts: "2026-09-10T10:00:00.000Z", session: "s1", cwd: home }
    );
    const [event] = streamLines("2026-09");
    expect(event).toMatchObject({
      v: EVENT_SCHEMA_VERSION,
      id,
      ts: "2026-09-10T10:00:00.000Z",
      type: "turn",
      session: "s1",
      runtime: "claude",
      channel: null,
      project: null,
      cwd: home,
      words: 4,
    });
    expect(typeof event?.machine).toBe("string");
    expect(typeof event?.actor).toBe("string");
  });

  test("the project is the binding whose folder holds the cwd, and null outside every binding", () => {
    const gizmo = resolve(home, "checkouts", "gizmo");
    writeFileSync(resolve(home, "bindings.json"), JSON.stringify({ gizmo }));
    appendEvent(
      "turn",
      {},
      { ts: "2026-09-10T10:00:00.000Z", cwd: resolve(gizmo, "src") }
    );
    appendEvent(
      "turn",
      {},
      { ts: "2026-09-10T10:00:01.000Z", cwd: resolve(home, "checkouts", "loose") }
    );
    expect(streamLines("2026-09").map((e) => e.project)).toEqual(["gizmo", null]);
  });

  test("the channel comes from PAL_CHANNEL unless the caller names one", () => {
    process.env.PAL_CHANNEL = "discord-mobile";
    appendEvent("turn", {}, { ts: "2026-09-10T10:00:00.000Z" });
    appendEvent("turn", {}, { ts: "2026-09-10T10:00:01.000Z", channel: null });
    expect(streamLines("2026-09").map((e) => e.channel)).toEqual([
      "discord-mobile",
      null,
    ]);
  });

  test("without a message to match, the newest line of the channel file names the channel", () => {
    const file = resolve(home, "channel.jsonl");
    process.env.PAL_CHANNEL = "discord";
    process.env.PAL_CHANNEL_FILE = file;
    writeFileSync(file, '{"sha256":"a","channel":"discord-mobile"}\n');
    appendEvent("turn", {}, { ts: "2026-09-10T10:00:00.000Z" });
    writeFileSync(
      file,
      '{"sha256":"a","channel":"discord-mobile"}\n{"sha256":"b","channel":"discord-voice"}\n'
    );
    appendEvent("turn", {}, { ts: "2026-09-10T10:00:01.000Z" });
    expect(streamLines("2026-09").map((e) => e.channel)).toEqual([
      "discord-mobile",
      "discord-voice",
    ]);
  });

  test("a missing, empty or unreadable channel file falls back to PAL_CHANNEL", () => {
    const file = resolve(home, "channel.jsonl");
    process.env.PAL_CHANNEL = "discord";
    process.env.PAL_CHANNEL_FILE = file;
    appendEvent("turn", {}, { ts: "2026-09-10T10:00:00.000Z" });
    writeFileSync(file, "\n");
    appendEvent("turn", {}, { ts: "2026-09-10T10:00:01.000Z" });
    writeFileSync(file, 'discord-mobile\n{"sha256":"a"}\n');
    appendEvent("turn", {}, { ts: "2026-09-10T10:00:02.000Z" });
    expect(streamLines("2026-09").map((e) => e.channel)).toEqual([
      "discord",
      "discord",
      "discord",
    ]);
  });

  test("a backfilled event keeps the id derived from its source", () => {
    appendEvent("turn", {}, { id: "git:abc123", ts: "2026-09-10T10:00:00.000Z" });
    expect(streamLines("2026-09")[0]?.id).toBe("git:abc123");
  });
});

describe("the type registry", () => {
  test("every registered type lists its fields", () => {
    for (const fields of Object.values(EVENT_FIELDS))
      expect(fields.length).toBeGreaterThan(0);
  });

  test("fields a type does not declare are dropped", () => {
    expect(admittedFields("turn", { words: 3, prompt: "x" })).toEqual({ words: 3 });
  });

  test("text longer than an enum is refused, so no message slips into the stream", () => {
    const long = "please rotate the staging credentials before the demo starts today";
    expect(admittedFields("turn", { mood: long, words: 2 })).toEqual({ words: 2 });
  });

  test("one level of nesting is kept, deeper structures and non-finite numbers are not", () => {
    const reply = { words: 10, listItems: 0, headings: 0, asked: false };
    expect(admittedFields("turn", { reply })).toEqual({ reply });
    expect(admittedFields("turn", { reply: { a: { b: { c: 1 } } } })).toEqual({});
    expect(admittedFields("turn", { gapSec: Number.NaN })).toEqual({});
  });
});

describe("the content store", () => {
  test("text goes to memory/content keyed by the event id, never into the stream", () => {
    const id = appendEvent(
      "turn",
      { words: 2 },
      { ts: "2026-09-10T10:00:00.000Z", content: { prompt: "secret plan" } }
    );
    const stream = readFileSync(
      resolve(home, "records", "bronze", "events", "2026-09.jsonl"),
      "utf-8"
    );
    const content = readFileSync(
      resolve(home, "records", "bronze", "event-text", "2026-09.jsonl"),
      "utf-8"
    );
    expect(stream).not.toContain("secret plan");
    expect(JSON.parse(content)).toMatchObject({
      id,
      type: "turn",
      prompt: "secret plan",
    });
  });
});

describe("a failed write", () => {
  test.skipIf(process.platform === "win32")("is swallowed and reported as no id", () => {
    const dir = resolve(home, "records", "bronze", "events");
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o500);

    try {
      expect(appendEvent("turn", {}, { ts: "2026-09-10T10:00:00.000Z" })).toBeNull();
    } finally {
      chmodSync(dir, 0o700);
    }
  });
});

describe("reading events back", () => {
  test("returns one type since a date, across months, in file order", () => {
    appendEvent("turn", { words: 1 }, { ts: "2026-08-30T10:00:00.000Z" });
    appendEvent("turn", { words: 2 }, { ts: "2026-09-20T10:00:00.000Z" });
    appendEvent("turn", { words: 3 }, { ts: "2026-10-01T10:00:00.000Z" });
    const words = eventsSince("turn", new Date("2026-09-15T00:00:00Z")).map(
      (e) => e.words
    );
    expect(words).toEqual([2, 3]);
  });

  test("the cut is the instant itself, not the month it falls in", () => {
    appendEvent("turn", { words: 1 }, { ts: "2026-09-15T09:59:59.999Z" });
    appendEvent("turn", { words: 2 }, { ts: "2026-09-15T10:00:00.000Z" });
    const words = eventsSince("turn", new Date("2026-09-15T10:00:00Z")).map(
      (e) => e.words
    );
    expect(words).toEqual([2]);
  });

  test("a month that has not changed is parsed once per process", () => {
    appendEvent("turn", { words: 1 }, { ts: "2026-09-01T10:00:00.000Z" });
    const [first] = eventsSince("turn", SEPTEMBER);
    const [again] = eventsSince("turn", SEPTEMBER);

    expect(again).toBe(first);
  });

  test("an event appended after a read is in the next read", () => {
    appendEvent("turn", { words: 1 }, { ts: "2026-09-01T10:00:00.000Z" });
    expect(eventsSince("turn", SEPTEMBER)).toHaveLength(1);

    appendEvent("turn", { words: 2 }, { ts: "2026-09-02T10:00:00.000Z" });
    expect(eventsSince("turn", SEPTEMBER).map((e) => e.words)).toEqual([1, 2]);
  });

  test("a month rewritten to the same size is read again", () => {
    appendEvent("turn", { words: 1 }, { ts: "2026-09-01T10:00:00.000Z" });
    expect(eventsSince("turn", SEPTEMBER).map((e) => e.words)).toEqual([1]);

    const file = septemberFile();
    writeFileSync(file, readFileSync(file, "utf-8").replace('"words":1', '"words":7'));
    utimesSync(file, new Date(), new Date(Date.now() + 60_000));
    expect(eventsSince("turn", SEPTEMBER).map((e) => e.words)).toEqual([7]);
  });

  test("a month with no file has no events", () => {
    expect(eventsInMonth("turn", SEPTEMBER)).toEqual([]);
    expect(eventsSince("turn", SEPTEMBER)).toEqual([]);
  });
});

describe("cost", () => {
  test("the median append stays under 5 ms once the process is warm", () => {
    appendEvent("turn", { words: 1 }, { ts: "2026-09-10T10:00:00.000Z" });

    expect(medianAppendMs(51)).toBeLessThan(5);
  });
});

describe("admittedFields table (plan step 2)", () => {
  test("a turn keeps no field nested deeper than one level", () => {
    expect(admittedFields("turn", { reply: { a: { b: { c: 1 } } } })).toEqual({});
  });

  test("a judge_call keeps a choice answer with its probabilities", () => {
    const fields = {
      systemOneAnswers: { r: { choice: "a", probabilities: { a: 0.9 } } },
    };
    expect(admittedFields("judge_call", fields)).toEqual(fields);
  });

  test("a judge_call keeps a score answer with its probability list", () => {
    const fields = {
      systemOneAnswers: { m: { score: 2, probabilities: [0.1, 0.3, 0.6] } },
    };
    expect(admittedFields("judge_call", fields)).toEqual(fields);
  });

  test("a judge_call drops an answer nested deeper than its allowance", () => {
    expect(
      admittedFields("judge_call", { systemOneAnswers: { r: { p: { x: { y: 1 } } } } })
    ).toEqual({});
  });

  test("a judge_call drops a field it does not declare", () => {
    expect(admittedFields("judge_call", { prompt: "x" })).toEqual({});
  });
});
