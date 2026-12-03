import { beforeEach, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { loadMachine } from "../src/core/machine";
import { reload } from "../src/core/settings";
import { palInferenceCalls } from "../src/silver/pal-inference";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

test("the pal-inference table holds inference_call and judge_call events and nothing else", () => {
  appendEvent(
    "judge_call",
    { caller: "rating", model: "jev-1.14.0", inputTokens: 1000 },
    {}
  );
  appendEvent("inference_call", { caller: "rating", model: "claude-haiku-4-5" }, {});
  appendEvent("session_start", {}, {});

  const types = palInferenceCalls().map((e) => e.type);
  expect(types.sort()).toEqual(["inference_call", "judge_call"]);
});

test("keeps only the fields a usage report reads", () => {
  appendEvent(
    "inference_call",
    { caller: "rating", model: "claude-haiku-4-5", inputTokens: 3, outputTokens: 4 },
    { id: "c1", ts: "2026-11-20T10:00:00.000Z", session: "s", cwd: "/work" }
  );

  expect(palInferenceCalls() as unknown[]).toEqual([
    {
      id: "c1",
      ts: "2026-11-20T10:00:00.000Z",
      type: "inference_call",
      machine: loadMachine().id,
      caller: "rating",
      model: "claude-haiku-4-5",
      inputTokens: 3,
      outputTokens: 4,
    },
  ]);
});

test("a call logged twice under one id counts once", () => {
  appendEvent(
    "inference_call",
    { caller: "a" },
    { id: "same", ts: "2026-11-20T10:00:00.000Z" }
  );
  appendEvent(
    "inference_call",
    { caller: "a" },
    { id: "same", ts: "2026-11-20T10:00:00.000Z" }
  );

  expect(palInferenceCalls()).toHaveLength(1);
});
