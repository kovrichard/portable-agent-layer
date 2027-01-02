import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent } from "../src/bronze/events";
import { loadMachine } from "../src/core/machine";
import { reload } from "../src/core/settings";
import { compactionsSince } from "../src/silver/compactions";
import { userActivity } from "../src/silver/project-activity";
import { forgetSilver, silverDir } from "../src/silver/silver";
import { measuredTurns } from "../src/silver/turns";
import { wrappedEvents } from "../src/silver/wrapped-events";
import { lastCompactionAt } from "../src/usage/session-events";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const turn = (ts: string, words: number, id?: string) =>
  appendEvent(
    "turn",
    { words, gapSec: 30, afterBreak: false },
    { ts, session: "s", id, runtime: "codex", channel: "discord" }
  );

describe("the project-activity silver table", () => {
  const at = "2026-11-02T10:00:00.000Z";
  const inProject = {
    project: "pal",
    session: "s",
    runtime: "codex",
    channel: "discord",
  } as const;

  test("keeps a minute's first and last model call in a project, however they arrived", () => {
    const call = (time: string) =>
      appendEvent(
        "model_call",
        {},
        { ts: `2026-11-02T10:00:${time}.000Z`, ...inProject }
      );
    call("30");
    userActivity();
    call("10");
    call("50");
    call("40");
    appendEvent("model_call", {}, { ts: "2026-11-02T10:01:05.000Z", ...inProject });
    appendEvent(
      "model_call",
      {},
      { ts: "2026-11-02T10:00:20.000Z", ...inProject, project: "other" }
    );

    const kept = userActivity();
    forgetSilver("project-activity");
    expect(userActivity()).toEqual(kept);
    expect(kept.map((e) => [e.project, e.ts])).toEqual([
      ["pal", "2026-11-02T10:00:10.000Z"],
      ["pal", "2026-11-02T10:00:50.000Z"],
      ["pal", "2026-11-02T10:01:05.000Z"],
      ["pal", "2026-11-02T10:01:05.000Z"],
      ["other", "2026-11-02T10:00:20.000Z"],
      ["other", "2026-11-02T10:00:20.000Z"],
    ]);
  });

  test("keeps the user's own turns, commits and model calls in a project, slimmed", () => {
    appendEvent("turn", { words: 3 }, { ts: at, id: "turn", ...inProject });
    appendEvent("commit", {}, { ts: at, id: "commit", ...inProject });
    appendEvent(
      "model_call",
      { entrypoint: "cli" },
      { ts: at, id: "call", ...inProject }
    );
    appendEvent(
      "model_call",
      { entrypoint: "sdk-cli" },
      { ts: at, id: "pal", ...inProject }
    );
    appendEvent("turn", { words: 3 }, { ts: at, id: "nowhere", session: "s" });
    appendEvent("reply", {}, { ts: at, id: "reply", ...inProject });

    const minute = (edge: string) => ({
      id: `calls|pal|2026-11-02T10:00|${edge}`,
      ts: at,
      type: "model_call",
      project: "pal",
    });
    expect(userActivity() as object[]).toEqual([
      ...["turn", "commit"].map((id) => ({
        id,
        ts: at,
        type: id,
        project: "pal",
        runtime: "codex",
        channel: "discord",
      })),
      minute("first"),
      minute("last"),
    ]);
  });

  test("holds an event logged twice once, however the reads fell", () => {
    appendEvent("turn", { words: 1 }, { ts: at, id: "same", ...inProject });
    userActivity();
    appendEvent("turn", { words: 1 }, { ts: at, id: "same", ...inProject });
    appendEvent("commit", {}, { ts: at, id: "next", ...inProject });

    const pieces = userActivity();
    forgetSilver("project-activity");
    expect(pieces).toEqual(userActivity());
    expect(pieces.map((e) => e.id)).toEqual(["same", "next"]);
  });
});

describe("the wrapped-events silver table", () => {
  const since = new Date("2026-11-01T00:00:00.000Z");
  const at = (time: string) => `2026-11-02T${time}.000Z`;
  const inSession = (session: string, project: string) =>
    ({ session, project, runtime: "claude" }) as const;

  test("keeps the events Wrapped looks inside, with only the fields it reads", () => {
    appendEvent(
      "turn",
      { words: 9, skimmed: true, corrected: false },
      { ts: at("10:00:00"), id: "t", channel: "discord", ...inSession("s", "pal") }
    );
    appendEvent(
      "reply",
      { words: 120, latencySec: 42 },
      { ts: at("10:01:00"), id: "r", ...inSession("s", "pal") }
    );

    const machine = loadMachine().id;
    expect(wrappedEvents(since) as object[]).toEqual([
      {
        id: "t",
        ts: at("10:00:00"),
        type: "turn",
        channel: "discord",
        skimmed: true,
        corrected: false,
        machine,
        ...inSession("s", "pal"),
      },
      {
        id: "r",
        ts: at("10:01:00"),
        type: "reply",
        latencySec: 42,
        machine,
        ...inSession("s", "pal"),
      },
    ]);
  });

  const ENVELOPE = ["id", "ts", "type", "session", "project", "runtime", "machine"];
  const readFields: Record<string, { kept: Record<string, unknown>; dropped: string }> = {
    turn: {
      kept: { reply: { words: 1 }, skimmed: true, corrected: true },
      dropped: "words",
    },
    reply: { kept: { latencySec: 3 }, dropped: "words" },
    tool_call: { kept: { skill: "s" }, dropped: "tool" },
    promise: { kept: { change: "done", lateSec: 0 }, dropped: "dueInSec" },
    project: { kept: { change: "registered" }, dropped: "status" },
    commit: { kept: {}, dropped: "hash" },
  };

  for (const [type, { kept, dropped }] of Object.entries(readFields)) {
    test(`keeps exactly the ${type} fields Wrapped reads`, () => {
      appendEvent(
        type as "turn",
        { ...kept, [dropped]: 7 },
        {
          ts: at("10:00:00"),
          channel: "discord",
          ...inSession("s", "pal"),
        }
      );
      const [row] = wrappedEvents(since);
      const channel = type === "turn" ? ["channel"] : [];

      expect(Object.keys(row ?? {}).sort()).toEqual(
        [...ENVELOPE, ...channel, ...Object.keys(kept)].sort()
      );
    });
  }

  test("stands a model call for its quarter hour, apart for PAL's own inference", () => {
    const call = (time: string, entrypoint: string) =>
      appendEvent(
        "model_call",
        { entrypoint, inputTokens: 9, model: "m" },
        { ts: at(time), ...inSession("s", "pal") }
      );
    call("10:00:05", "cli");
    call("10:14:00", "cli");
    call("10:03:00", "sdk-cli");
    call("10:15:00", "cli");

    const rows = wrappedEvents(since);
    expect(rows.map((e) => [e.type, e.entrypoint, e.ts])).toEqual([
      ["model_call", "cli", at("10:00:00")],
      ["model_call", "sdk-cli", at("10:00:00")],
      ["model_call", "cli", at("10:15:00")],
    ]);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
      ["entrypoint", "id", "machine", "project", "session", "ts", "type"].sort()
    );
  });

  test("stands a tool call that loaded no skill for its quarter hour, apart from other events", () => {
    appendEvent(
      "tool_call",
      { tool: "Bash" },
      { ts: at("10:00:05"), ...inSession("s", "pal") }
    );
    appendEvent(
      "tool_call",
      { tool: "Read" },
      { ts: at("10:10:00"), ...inSession("s", "pal") }
    );
    appendEvent("hook_run", {}, { ts: at("10:01:00"), ...inSession("s", "pal") });

    expect(wrappedEvents(since).map((e) => [e.type, e.ts])).toEqual([
      ["tool_call", at("10:00:00")],
      ["hook_run", at("10:00:00")],
    ]);
  });

  test("keeps model calls, tool calls and the rest apart in one quarter hour", () => {
    const where = { ts: at("10:00:05"), ...inSession("s", "pal") };
    appendEvent("hook_run", {}, where);
    appendEvent("model_call", { entrypoint: "cli" }, where);
    appendEvent("tool_call", { tool: "Bash", skill: null }, where);
    appendEvent("skill_hinted", { skill: "s", triggers: [], score: 1 }, where);
    appendEvent("rating", {}, where);

    const rows = wrappedEvents(since);
    expect(rows.map((e) => e.type)).toEqual(["hook_run", "model_call", "tool_call"]);
    expect(rows.every((e) => e.id.startsWith("presence|"))).toBe(true);
  });

  test("stands one row per session, project and quarter hour for every other event", () => {
    appendEvent("hook_run", {}, { ts: at("10:00:05"), ...inSession("s", "pal") });
    appendEvent("hook_run", {}, { ts: at("10:14:59"), ...inSession("s", "pal") });
    appendEvent("session_start", {}, { ts: at("10:05:00"), ...inSession("s", "pal") });
    appendEvent("hook_run", {}, { ts: at("10:15:00"), ...inSession("s", "pal") });
    appendEvent("hook_run", {}, { ts: at("10:05:00"), ...inSession("other", "pal") });
    appendEvent("hook_run", {}, { ts: at("10:05:00"), ...inSession("s", "klint") });

    expect(wrappedEvents(since).map((e) => [e.session, e.project, e.ts])).toEqual([
      ["s", "pal", at("10:00:00")],
      ["s", "pal", at("10:15:00")],
      ["other", "pal", at("10:00:00")],
      ["s", "klint", at("10:00:00")],
    ]);
  });

  test("holds a row once however the reads fell", () => {
    appendEvent("hook_run", {}, { ts: at("10:00:05"), ...inSession("s", "pal") });
    wrappedEvents(since);
    appendEvent("hook_run", {}, { ts: at("10:10:00"), ...inSession("s", "pal") });
    appendEvent("commit", {}, { ts: at("10:11:00"), id: "c", ...inSession("s", "pal") });

    const pieces = wrappedEvents(since);
    forgetSilver("wrapped-events");
    expect(pieces).toEqual(wrappedEvents(since));
    expect(pieces).toHaveLength(2);
  });
});

describe("the turns silver table", () => {
  test("keeps each turn's measures and nothing it does not need", () => {
    turn("2026-11-02T10:00:00.000Z", 12, "t1");

    expect(measuredTurns()).toEqual([
      expect.objectContaining({
        id: "t1",
        ts: "2026-11-02T10:00:00.000Z",
        type: "turn",
        session: "s",
        runtime: "codex",
        channel: "discord",
        words: 12,
        gapSec: 30,
        afterBreak: false,
      }),
    ]);
    expect(Object.keys(measuredTurns()[0] ?? {})).not.toContain("machine");
  });

  test("holds a turn logged twice once, the first copy, however the reads fell", () => {
    turn("2026-11-02T10:00:00.000Z", 1, "same");
    measuredTurns();
    turn("2026-11-02T10:00:00.000Z", 9, "same");
    turn("2026-11-03T10:00:00.000Z", 2, "other");
    turn("2026-11-03T10:00:00.000Z", 8, "other");

    const pieces = measuredTurns();
    forgetSilver("turns");
    expect(pieces).toEqual(measuredTurns());
    expect(pieces.map((t) => [t.id, t.words])).toEqual([
      ["same", 1],
      ["other", 2],
    ]);
  });

  test("a month stored before it kept whether a hint was due is built again", () => {
    appendEvent(
      "turn",
      { words: 3, wouldHint: true },
      { ts: "2026-11-02T10:00:00.000Z", session: "s" }
    );
    measuredTurns();
    const file = resolve(silverDir(), "turns", "2026-11.json");
    const stored = JSON.parse(readFileSync(file, "utf-8"));
    const [{ wouldHint: _, ...asStoredBefore }] = stored.part;
    writeFileSync(
      file,
      JSON.stringify({ ...stored, version: 2, part: [asStoredBefore] })
    );

    expect(measuredTurns().map((t) => t.wouldHint)).toEqual([true]);
  });

  test("reads only from the month asked for", () => {
    turn("2026-10-02T10:00:00.000Z", 1);
    turn("2026-11-02T10:00:00.000Z", 2);

    expect(measuredTurns(new Date("2026-11-20T00:00:00Z")).map((t) => t.words)).toEqual([
      2,
    ]);
  });
});

describe("the compactions silver table", () => {
  const compacted = (ts: string, session: string | null, id?: string) =>
    appendEvent(
      "compaction",
      { trigger: "auto", contextTokens: 150_000, withInstructions: false },
      { ts, session, id, runtime: "claude" }
    );

  test("holds when each session was compacted, once per event, across reads", () => {
    compacted("2026-11-02T10:00:00.000Z", "s", "c1");
    compactionsSince(new Date("2026-11-01T00:00:00Z"));
    compacted("2026-11-02T10:00:00.000Z", "s", "c1");
    compacted("2026-11-03T10:00:00.000Z", null, "c2");

    const kept = { runtime: "claude", trigger: "auto", contextTokens: 150_000 };
    expect(compactionsSince(new Date("2026-11-01T00:00:00Z"))).toEqual([
      { id: "c1", ts: "2026-11-02T10:00:00.000Z", session: "s", ...kept },
      { id: "c2", ts: "2026-11-03T10:00:00.000Z", session: null, ...kept },
    ]);
  });

  test("gives a session's last compaction within the week before", () => {
    const now = new Date("2026-11-20T12:00:00.000Z");
    compacted("2026-11-01T10:00:00.000Z", "s");
    compacted("2026-11-15T10:00:00.000Z", "s");
    compacted("2026-11-18T10:00:00.000Z", "s");
    compacted("2026-11-19T10:00:00.000Z", "other");

    expect(lastCompactionAt("s", now)).toBe("2026-11-18T10:00:00.000Z");
    expect(lastCompactionAt("s", new Date("2026-11-25T10:00:00.000Z"))).toBe(
      "2026-11-18T10:00:00.000Z"
    );
    expect(lastCompactionAt("s", new Date("2026-11-30T12:00:00.000Z"))).toBeNull();
    expect(lastCompactionAt(null, now)).toBeNull();
  });

  test("leaves out a subagent's, which carries the main session's id", () => {
    compacted("2026-11-18T10:00:00.000Z", "s", "main");
    appendEvent(
      "compaction",
      { trigger: "auto", contextTokens: null, agentId: "a990c43302a0913c4" },
      { ts: "2026-11-19T10:00:00.000Z", session: "s", id: "sub", runtime: "claude" }
    );

    const since = new Date("2026-11-01T00:00:00Z");
    expect(compactionsSince(since).map((c) => c.id)).toEqual(["main"]);
    expect(lastCompactionAt("s", new Date("2026-11-20T12:00:00.000Z"))).toBe(
      "2026-11-18T10:00:00.000Z"
    );
  });
});
