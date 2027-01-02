import { beforeEach, describe, expect, test } from "bun:test";
import { lastWorkedOnTitles } from "../src/progress/last-worked-on";
import { on, open, record } from "./lib/stale-fixture";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

describe("what a project's last session worked on", () => {
  test("is the title of the item it last touched, finished or not", () => {
    open(on(0), "a");
    open(on(0), "b");
    record(on(1), "a", "done", {});

    expect(lastWorkedOnTitles()("pal")).toBe("Item a");
  });

  test("counts the note PAL left at the session's end", () => {
    open(on(0), "a");
    open(on(1), "b");
    record(on(2), "a", "stopped", { text: "Copied.", auto: true });

    expect(lastWorkedOnTitles()("pal")).toBe("Item a");
  });

  test("is not what PAL recorded about it later", () => {
    open(on(0), "a");
    open(on(1), "b");
    record(on(2), "a", "pr-settled", {
      ref: "#1",
      state: "merged",
      at: on(2).toISOString(),
    });
    record(on(2), "", "git-cursor", { branch: "main", head: "abc1234" });

    expect(lastWorkedOnTitles()("pal")).toBe("Item b");
  });

  test("is each project's own, and none for one without work", () => {
    open(on(0), "a");
    open(on(1), "b", null, { scope: "shop" });
    const titleOf = lastWorkedOnTitles();

    expect([titleOf("pal"), titleOf("shop"), titleOf("unknown")]).toEqual([
      "Item a",
      "Item b",
      undefined,
    ]);
  });
});
