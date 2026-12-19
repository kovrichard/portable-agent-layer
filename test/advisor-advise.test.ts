import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type AdviseDeps, advise } from "../src/advisor/advise";
import type { AdvisorEntry } from "../src/advisor/history";
import { adviseFromCli } from "../src/cli/advise";
import type { InferenceOptions, InferenceResult } from "../src/inference/inference-types";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const HOME = testHome(import.meta.file);

beforeEach(() => {
  process.env.PAL_HOME = HOME;
  removeOnceReleased(HOME);
  mkdirSync(HOME, { recursive: true });
});

function deps(entries: AdvisorEntry[], reply: InferenceResult) {
  const calls: InferenceOptions[] = [];
  const built: AdviseDeps = {
    agent: "claude",
    lookup: () => ({
      found: { sessionId: "s-1", path: "/x", read: async () => entries },
    }),
    infer: async (opts) => {
      calls.push(opts);

      return reply;
    },
  };

  return { calls, built };
}

function loggedLines(store: string): Record<string, unknown>[] {
  const month = new Date().toISOString().slice(0, 7);
  const file = resolve(HOME, "records/bronze", store, `${month}.jsonl`);

  return readFileSync(file, "utf-8")
    .trim()
    .split("\n")
    .map((text) => JSON.parse(text))
    .filter((event) => event.type === "advisor_call");
}

describe("advise", () => {
  test("asks the flagship tier with the transcript and logs the advice", async () => {
    const { calls, built } = deps([{ kind: "user", text: "build it" }], {
      success: true,
      output: " Do X first. ",
      model: "m-1",
    });

    const result = await advise(built);

    expect(result).toMatchObject({ advice: "Do X first.", model: "m-1" });
    expect(calls[0]).toMatchObject({
      tier: "flagship",
      caller: "advisor",
      sessionId: "s-1",
    });
    expect(calls[0]?.user).toContain("## USER\nbuild it");
    expect(loggedLines("events")[0]).toMatchObject({
      session: "s-1",
      model: "m-1",
      entries: 1,
      failure: null,
    });
    expect(loggedLines("event-text")[0]).toMatchObject({ advice: " Do X first. " });
  });

  test("a failed call is an error and is still logged", async () => {
    const { built } = deps([{ kind: "user", text: "x" }], {
      success: false,
      error: "boom",
    });

    expect(await advise(built)).toEqual({ error: "The advisor did not answer: boom" });
    expect(loggedLines("events")[0]).toMatchObject({ failure: "boom", adviceChars: 0 });
  });

  test("an agent without a transcript reader says so and calls no model", async () => {
    const { calls, built } = deps([], { success: true, output: "x" });
    built.lookup = () => ({ missing: "not supported" });

    expect(await advise(built)).toEqual({ error: "not supported" });
    expect(calls).toHaveLength(0);
  });

  test("the CLI prints the advice under a header and exits 0", async () => {
    const out: string[] = [];
    const spy = spyOn(console, "log").mockImplementation((text) => out.push(text));
    const { built } = deps([{ kind: "user", text: "x" }], {
      success: true,
      output: "advice",
      model: "m-1",
    });

    expect(await adviseFromCli(built)).toBe(0);
    spy.mockRestore();
    expect(out[0]).toBe("Advisor (m-1) read 1 entries:\n\nadvice");
  });
});
