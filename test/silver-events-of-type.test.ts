import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { eventsFrom, eventsOfTypeTable } from "../src/silver/events-of-type";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const table = eventsOfTypeTable({
  name: "test-doctor-runs",
  summary: "doctor runs for a test",
  type: "doctor_run",
  kept: ["failing"],
});

const run = (id: string, ts: string) =>
  appendEvent("doctor_run", { failing: [id], warnings: ["w"] }, { ts, id, session: "s" });

describe("a table of one event type", () => {
  test("holds only that type, each event with only the kept fields", () => {
    run("a", "2026-11-02T10:00:00.000Z");
    appendEvent("pal_bug_signal", { trigger: "t", surface: "", verdict: null });

    expect(eventsFrom(table, new Date("2026-11-01T00:00:00.000Z")) as unknown[]).toEqual([
      { id: "a", ts: "2026-11-02T10:00:00.000Z", type: "doctor_run", failing: ["a"] },
    ]);
  });

  test("reads from `since` on, `since` itself included, oldest first", () => {
    run("early", "2026-11-02T10:00:00.000Z");
    run("edge", "2026-11-03T10:00:00.000Z");
    run("late", "2026-12-01T10:00:00.000Z");

    const ids = eventsFrom(table, new Date("2026-11-03T10:00:00.000Z")).map((e) => e.id);

    expect(ids).toEqual(["edge", "late"]);
  });

  test("a table of several types holds each of them, and no other", () => {
    const both = eventsOfTypeTable({
      name: "test-runs-and-signals",
      summary: "doctor runs and bug signals for a test",
      type: ["doctor_run", "pal_bug_signal"],
      kept: [],
    });
    run("a", "2026-11-02T10:00:00.000Z");
    appendEvent("pal_bug_signal", { trigger: "t", surface: "", verdict: null });
    appendEvent("sync", { pushed: 1 });

    expect(eventsFrom(both, new Date(0)).map((e) => e.type)).toEqual([
      "doctor_run",
      "pal_bug_signal",
    ]);
  });

  test("holds only the events `where` lets in, judged by their whole event", () => {
    const some = eventsOfTypeTable({
      name: "test-some-runs",
      summary: "some doctor runs for a test",
      type: "doctor_run",
      kept: [],
      where: ({ session }) => session === "s",
    });
    run("a", "2026-11-02T10:00:00.000Z");
    appendEvent("doctor_run", { failing: [] }, { session: "other" });

    expect(eventsFrom(some, new Date(0)).map((e) => e.id)).toEqual(["a"]);
  });

  test("an event logged twice, in different months, is one event", () => {
    run("a", "2026-11-02T10:00:00.000Z");
    run("a", "2026-12-02T10:00:00.000Z");

    expect(eventsFrom(table, new Date(0)).map((e) => e.ts)).toEqual([
      "2026-11-02T10:00:00.000Z",
    ]);
  });
});
