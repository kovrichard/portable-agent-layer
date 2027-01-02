import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { loadMachine } from "../src/core/machine";
import { reload } from "../src/core/settings";
import {
  injectedSessions,
  newestStartBesidesRules,
} from "../src/silver/context-injections";
import { modelCallHours } from "../src/silver/model-calls";
import { turnCalls } from "../src/silver/turn-costs";
import { workDone } from "../src/silver/work-done";
import { turnCost } from "../src/tools/lib/cost/leaderboards";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const turn = (ts: string, session = "s1", id?: string) =>
  appendEvent("turn", {}, { ts, session, project: "pal", id });

function call(ts: string, session = "s1", costUsd = 1, input = 1) {
  appendEvent(
    "model_call",
    { model: "kimi", costUsd, inputTokens: input },
    { ts, session, runtime: "opencode" }
  );
}

describe("the turn-costs silver table", () => {
  test("gives each turn its session's calls until the next turn", () => {
    turn("2026-10-01T10:00:00.000Z");
    call("2026-10-01T10:01:00.000Z");
    call("2026-10-01T10:02:00.000Z", "s2");
    turn("2026-10-01T10:05:00.000Z");
    call("2026-10-01T10:06:00.000Z", "s1", 2);
    call("2026-10-01T10:07:00.000Z", "s1", 3);

    expect(turnCalls().map(turnCost)).toEqual([1, 5]);
  });

  test("a turn keeps the calls it ran into the next month", () => {
    turn("2026-09-30T23:59:00.000Z");
    call("2026-09-30T23:59:30.000Z");
    call("2026-10-01T00:00:30.000Z", "s1", 2);
    turn("2026-10-01T00:05:00.000Z");
    call("2026-10-01T00:06:00.000Z", "s1", 4);

    expect(turnCalls().map(turnCost)).toEqual([3, 4]);
  });

  test("a call past the next month's first day finishes no turn of the month before", () => {
    turn("2026-09-30T23:59:00.000Z");
    call("2026-10-01T23:59:00.000Z", "s1", 2);
    call("2026-10-02T00:00:00.000Z", "s1", 4);

    expect(turnCalls().map(turnCost)).toEqual([2]);
  });

  test("reads a month in time order, whatever order bronze logged it in", () => {
    call("2026-10-01T10:01:00.000Z", "s1", 2);
    turn("2026-10-01T10:00:00.000Z");

    expect(turnCalls().map(turnCost)).toEqual([2]);
  });

  test("a turn or call with no session belongs to no turn", () => {
    appendEvent("turn", {}, { ts: "2026-10-01T10:00:00.000Z", session: null });
    appendEvent(
      "model_call",
      { model: "kimi", costUsd: 1 },
      { ts: "2026-10-01T10:01:00.000Z", session: null, runtime: "opencode" }
    );

    expect(turnCalls()).toEqual([]);
  });

  test("calls before a session's first turn belong to no turn", () => {
    call("2026-10-01T09:00:00.000Z");
    turn("2026-10-01T10:00:00.000Z");

    expect(turnCalls().map(turnCost)).toEqual([null]);
  });

  test("a call a forked session copied counts in the turn that made it", () => {
    turn("2026-10-01T10:00:00.000Z", "original");
    turn("2026-10-01T10:00:30.000Z", "fork");

    for (const session of ["original", "fork"])
      appendEvent(
        "model_call",
        { model: "claude-opus-5", inputTokens: 1_000_000 },
        { ts: "2026-10-01T10:01:00.000Z", session, runtime: "claude" }
      );

    expect(turnCalls().map((t) => t.calls.length)).toEqual([1, 0]);
  });

  test("counts the tools each turn ran, into the next month's first day", () => {
    const tool = (ts: string, session = "s1") =>
      appendEvent("tool_call", { tool: "Bash" }, { ts, session });
    turn("2026-09-30T23:59:00.000Z");
    tool("2026-09-30T23:59:10.000Z");
    tool("2026-10-01T00:00:10.000Z");
    tool("2026-10-01T00:00:20.000Z", "s2");
    turn("2026-10-01T00:05:00.000Z");
    tool("2026-10-01T00:06:00.000Z");
    call("2026-10-01T00:07:00.000Z");
    tool("2026-10-02T00:00:00.000Z", "s3");

    const turns = turnCalls();
    expect(turns.map((t) => t.tools)).toEqual([2, 1]);
    expect(turns.map((t) => t.calls.reduce((sum, c) => sum + c.calls, 0))).toEqual([
      0, 1,
    ]);
  });
});

describe("the model-calls silver table for cost", () => {
  test("keeps each session, billing and plan apart, and marks extra usage", () => {
    const billed = (
      session: string,
      billing: string,
      plan?: string,
      extraUsage?: boolean
    ) =>
      appendEvent(
        "model_call",
        { model: "kimi", billing, plan, extraUsage },
        { ts: "2026-10-01T10:00:00.000Z", session, runtime: "opencode" }
      );
    billed("a", "subscription", "max", true);
    billed("a", "api");
    billed("b", "api");

    expect(
      modelCallHours().map((h) => [h.session, h.billing, h.plan, h.extraUsage, h.calls])
    ).toEqual([
      ["a", "subscription", "max", true, 1],
      ["a", "api", null, false, 1],
      ["b", "api", null, false, 1],
    ]);
  });

  test("files a call with no billing as unknown", () => {
    call("2026-10-01T10:00:00.000Z");

    expect(modelCallHours()[0]?.billing).toBe("unknown");
  });
});

describe("the context-injections silver table", () => {
  const injected = (ts: string, session: string | null, chars: number, id?: string) =>
    appendEvent(
      "context_injected",
      { instructionsChars: chars, semiStaticChars: chars * 2, dynamicChars: chars * 3 },
      { ts, session, id, runtime: "codex" }
    );

  test("adds up a session's injections across months, dated by its first", () => {
    injected("2026-10-01T10:00:00.000Z", "s1", 10);
    injected("2026-09-30T10:00:00.000Z", "s1", 1);
    injected("2026-10-02T10:00:00.000Z", null, 5, "lonely");

    const machine = loadMachine().id;
    expect(injectedSessions()).toEqual([
      {
        session: "s1",
        machine,
        runtime: "codex",
        project: null,
        since: "2026-09-30T10:00:00.000Z",
        instructionsChars: 11,
        semiStaticChars: 22,
        dynamicChars: 33,
        besidesRules: { all: 6, reminder: 3 },
      },
      {
        session: "lonely",
        machine,
        runtime: "codex",
        project: null,
        since: "2026-10-02T10:00:00.000Z",
        instructionsChars: 5,
        semiStaticChars: 10,
        dynamicChars: 15,
        besidesRules: { all: 30, reminder: 15 },
      },
    ]);
  });

  const started = (
    ts: string,
    session: string,
    dynamicChars: number,
    project: string | null = "shop"
  ) =>
    appendEvent(
      "context_injected",
      {
        instructionsChars: 100,
        semiStaticChars: 60,
        dynamicChars,
        rulesChars: 50,
        reminderRulesChars: 30,
      },
      { ts, session, project }
    );

  test("the newest session start is known without the user's rules and without its compactions", () => {
    expect(newestStartBesidesRules(["shop"])).toBeNull();
    started("2026-10-01T09:00:00.000Z", "older", 8_000);
    started("2026-10-02T10:00:00.000Z", "new", 40);
    started("2026-10-02T12:00:00.000Z", "new", 9_000);
    started("2026-10-01T10:00:00.000Z", "old", 7_000);

    expect(newestStartBesidesRules(["shop"])).toEqual({
      all: 150,
      reminder: 10,
      elsewhere: false,
    });
  });

  test("the newest session start is the project's own, whichever project was worked on last", () => {
    started("2026-10-01T10:00:00.000Z", "s1", 1_030, "former");
    started("2026-10-02T10:00:00.000Z", "s2", 2_030, null);
    started("2026-10-03T10:00:00.000Z", "s3", 3_030, "blog");
    const reminder = (names: string[] | null) => {
      const start = newestStartBesidesRules(names);

      return [start?.reminder, start?.elsewhere];
    };

    expect(reminder(["shop", "former"])).toEqual([1_000, false]);
    expect(reminder(["blog"])).toEqual([3_000, false]);
    expect(reminder(null)).toEqual([2_000, false]);
    expect(reminder(["new"])).toEqual([3_000, true]);
  });

  test("dates a session by its earliest injection even when that was logged later", () => {
    injected("2026-10-05T10:00:00.000Z", "s1", 1);
    injected("2026-10-01T10:00:00.000Z", "s1", 1);

    expect(injectedSessions()[0]?.since).toBe("2026-10-01T10:00:00.000Z");
  });

  test("counts an injection logged twice once", () => {
    injected("2026-10-01T10:00:00.000Z", "s1", 10, "same");
    injected("2026-10-01T10:00:00.000Z", "s1", 10, "same");

    expect(injectedSessions()[0]?.instructionsChars).toBe(10);
  });
});

describe("the work-done silver table", () => {
  test("holds every commit and every kept commitment once", () => {
    appendEvent("commit", {}, { ts: "2026-10-01T10:00:00.000Z", id: "c1" });
    appendEvent("commit", {}, { ts: "2026-10-01T10:00:00.000Z", id: "c1" });
    appendEvent(
      "commitment",
      { outcome: "kept" },
      { ts: "2026-10-02T10:00:00.000Z", id: "k" }
    );
    appendEvent("commitment", { outcome: "broken" }, { ts: "2026-10-02T10:00:00.000Z" });

    expect(workDone()).toEqual([
      { id: "c1", ts: "2026-10-01T10:00:00.000Z", kind: "commit" },
      { id: "k", ts: "2026-10-02T10:00:00.000Z", kind: "kept" },
    ]);
  });
});
