import { beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { readEvents, type WorkEvent } from "../src/progress/progress-tree";
import { readStale } from "../src/progress/stale-pass";
import {
  closeOn,
  habitOfNotReturning,
  leftAloneLongEnough,
  on,
  open,
  projectWorkedOn,
  record,
  SCOPE,
  statusOf,
  treeOf,
} from "./lib/stale-fixture";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

const closings = () =>
  readEvents().filter(
    (event): event is Extract<WorkEvent, { type: "stale" }> => event.type === "stale"
  );

describe("an item nobody came back to", () => {
  test("closes after the learned number of worked days, and not a day sooner", () => {
    habitOfNotReturning();
    open(on(0), "x");
    projectWorkedOn([1, 2, 3, 4]);
    expect(readStale({ now: on(4, 14) }).limit.days).toBe(5);
    closeOn(4);
    expect(statusOf("x")).toBe("open");

    record(on(5), "busy-pal", "stopped", { text: "day 5" });
    closeOn(5);
    expect(statusOf("x")).toBe("stale");
    expect(statusOf("busy-pal")).toBe("open");
  });

  test("stays open however long its project rests", () => {
    habitOfNotReturning();
    open(on(0), "x");
    projectWorkedOn([1, 2, 3, 4]);
    closeOn(90);

    expect(statusOf("x")).toBe("open");
  });

  test("closes together with the item it sits under, when that one was left alone as well", () => {
    habitOfNotReturning();
    open(on(0), "parent");
    open(on(0), "child", "parent");
    projectWorkedOn([1, 2, 3, 4, 5]);
    closeOn(5);

    expect([statusOf("parent"), statusOf("child")]).toEqual(["stale", "stale"]);
  });

  test("closes as one line of its project's log that names no item of its own, for a PAL that does not know it", () => {
    leftAloneLongEnough("x");
    open(on(0), "y");
    closeOn(5);
    const own = closings().filter((event) => event.scope === SCOPE);

    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({
      node: "",
      after: 5,
      items: [
        { node: "x", touched: on(0).toISOString() },
        { node: "y", touched: on(0).toISOString() },
      ],
    });
  });

  test("is an audited decision: who made it, and the numbers it rests on", () => {
    leftAloneLongEnough();
    closeOn(5);
    const audited = eventsSince("work_stale", new Date(0));

    expect(audited.find((event) => event.project === SCOPE)).toMatchObject({
      session: "closer",
      authority: "agent",
      items: 1,
      afterDays: 5,
      leftAlone: 41,
      returned: 0,
    });
  });
});

describe("an item that never closes", () => {
  test("is one that waits on the user, and what that one sits under", () => {
    habitOfNotReturning();
    open(on(0), "parent");
    open(on(0), "x", "parent");
    record(on(0), "x", "wait", { on: "a decision" });
    projectWorkedOn([1, 2, 3, 4, 5]);
    closeOn(5);

    expect([statusOf("x"), statusOf("parent")]).toEqual(["waiting", "open"]);
  });

  test("is one with an open item under it that is not stale, a finished one between them or not", () => {
    habitOfNotReturning();
    open(on(0), "grandparent");
    open(on(0), "parent", "grandparent");
    open(on(0), "child", "parent");
    record(on(0), "parent", "done", {});
    projectWorkedOn([1, 2, 3, 4, 5]);
    record(on(3, 11), "child", "stopped", { text: "further" });
    closeOn(5);

    expect([statusOf("grandparent"), statusOf("child")]).toEqual(["open", "open"]);
  });

  test("is the one the starting session is on", () => {
    leftAloneLongEnough();
    closeOn(5, 14, "session-x");

    expect(statusOf("x")).toBe("open");
  });

  test("is one another session is on that wrote within the last two hours", () => {
    leftAloneLongEnough();
    record(on(5, 13), "busy-pal", "decide", { text: "aside" }, { session: "session-x" });
    closeOn(5, 14);
    expect(statusOf("x")).toBe("open");

    closeOn(5, 16);
    expect(statusOf("x")).toBe("stale");
  });

  test("is one with a pull request PAL has not recorded as merged or closed", () => {
    leftAloneLongEnough();
    record(on(0), "x", "attach", { kind: "pr", ref: "#7" });
    record(on(0), "x", "attach", { kind: "pr", ref: "#8" });
    const settle = (ref: string) =>
      record(on(0, 11), "x", "pr-settled", {
        ref,
        state: "closed",
        at: on(0, 11).toISOString(),
      });
    settle("#7");
    closeOn(5);
    expect(statusOf("x")).toBe("open");

    settle("#8");
    closeOn(5);
    expect(statusOf("x")).toBe("stale");
  });

  test("is one with a follow-up due today or later", () => {
    leftAloneLongEnough();
    record(on(0), "x", "follow-up", { text: "without a date" });
    record(on(0), "x", "follow-up", { text: "ask the vendor", due: "2026-10-06" });
    closeOn(5);
    expect(statusOf("x")).toBe("open");

    closeOn(6);
    expect(statusOf("x")).toBe("stale");
  });

  test("is not one whose pull request is named with words around the number, once that one ended", () => {
    leftAloneLongEnough();
    record(on(0), "x", "attach", { kind: "pr", ref: "166 Phase 3a: evidence" });
    closeOn(5);
    expect(statusOf("x")).toBe("open");

    record(on(0, 11), "x", "pr-settled", {
      ref: "#166",
      state: "merged",
      at: on(0, 11).toISOString(),
    });
    closeOn(5);
    expect(statusOf("x")).toBe("stale");
  });

  test("is one with a list of pull requests until the last of them ended", () => {
    leftAloneLongEnough();
    record(on(0), "x", "attach", { kind: "pr", ref: "560 561" });
    const settle = (ref: string) =>
      record(on(0, 11), "x", "pr-settled", {
        ref,
        state: "merged",
        at: on(0, 11).toISOString(),
      });
    settle("560");
    closeOn(5);
    expect(statusOf("x")).toBe("open");

    settle("561");
    closeOn(5);
    expect(statusOf("x")).toBe("stale");
  });

  test("is not one whose pull request names none", () => {
    leftAloneLongEnough();
    record(on(0), "x", "attach", { kind: "pr", ref: "the one about evidence" });
    closeOn(5);

    expect(statusOf("x")).toBe("stale");
  });

  test.each(["next week", "2027-99-99", "2027-02-30"])(
    "is not one whose follow-up is due %s, which is no date",
    (due) => {
      leftAloneLongEnough();
      record(on(0), "x", "follow-up", { text: "ask the vendor", due });
      closeOn(5);

      expect(statusOf("x")).toBe("stale");
    }
  );

  test("is not one a session's end left a note on, which is no work", () => {
    leftAloneLongEnough();
    record(on(4), "x", "stopped", { text: "Done: a summary", auto: true });
    closeOn(5);

    expect(statusOf("x")).toBe("stale");
  });
});

describe("an item closed as stale", () => {
  const closedX = () => {
    leftAloneLongEnough();
    record(on(0), "x", "decide", { text: "keep it small" });
    closeOn(5);
    expect(statusOf("x")).toBe("stale");
  };

  const returns = {
    "entering it": () => record(on(6), "x", "enter", {}),
    "recording on it": () => record(on(6), "x", "stopped", { text: "again" }),
    "a decision on it": () => record(on(6), "x", "decide", { text: "go on" }),
    "attaching to it": () =>
      record(on(6), "x", "attach", { kind: "commit", ref: "abc1234" }),
    "a follow-up on it": () =>
      record(on(6), "x", "follow-up", { text: "ask the vendor" }),
    "opening something under it": () => open(on(6), "new", "x"),
    "parking it": () => record(on(6), "x", "park", {}),
  };

  for (const [what, comeBack] of Object.entries(returns)) {
    test(`comes back with its notes by ${what}, which is a return`, () => {
      closedX();
      comeBack();
      const back = treeOf().nodes.get("x");

      expect(readStale().limit.returned).toBe(1);
      expect(statusOf("x")).toBe("open");
      expect(back?.closedAsStale).toBeNull();
      expect(back?.decisions[0]?.text).toBe("keep it small");
    });
  }

  const fromTheRoot = { session: "newcomer" };
  const recordedFromTheRoot = {
    "a stopped-at": () => record(on(6), "x", "stopped", { text: "again" }, fromTheRoot),
    "a follow-up": () =>
      record(on(6), "x", "follow-up", { text: "ask the vendor" }, fromTheRoot),
  };

  for (const [what, recordOnIt] of Object.entries(recordedFromTheRoot)) {
    test(`is picked up by the session at its project's root that records ${what} on it`, () => {
      closedX();
      recordOnIt();

      expect(statusOf("x")).toBe("open");
      expect(treeOf(SCOPE, "newcomer").active).toBe("x");
    });
  }

  test("leaves a session that is on something else where it is", () => {
    closedX();
    open(on(6), "other", null, { session: "newcomer" });
    record(on(6, 11), "x", "decide", { text: "aside" }, { session: "newcomer" });

    expect(treeOf(SCOPE, "newcomer").active).toBe("other");
  });

  test("brings back what it sits under too, so it is not out of sight", () => {
    habitOfNotReturning();
    open(on(0), "parent");
    open(on(0), "child", "parent");
    projectWorkedOn([1, 2, 3, 4, 5]);
    closeOn(5);
    record(on(6), "child", "enter", {});

    expect([statusOf("parent"), statusOf("child")]).toEqual(["open", "open"]);
  });

  test("comes back by waiting on the user, which is a return", () => {
    closedX();
    record(on(6), "x", "wait", { on: "a decision" });

    expect(treeOf().nodes.get("x")).toMatchObject({
      status: "waiting",
      closedAsStale: null,
    });
    expect(treeOf().touched.get("x")).toBe(on(6).toISOString());
    expect(readStale().limit.returned).toBe(1);
  });

  test("is not brought back by how its PR ended", () => {
    closedX();
    record(on(6), "x", "pr-settled", {
      ref: "#1",
      state: "merged",
      at: on(6).toISOString(),
    });

    expect(statusOf("x")).toBe("stale");
  });

  describe("when a resumed session's end note lands on it", () => {
    const noteOn = (day: number) =>
      record(on(day), "x", "stopped", { text: "Done: a summary", auto: true });

    test("is open again, and what it sits under with it", () => {
      habitOfNotReturning();
      open(on(0), "parent");
      open(on(0), "x", "parent");
      projectWorkedOn([1, 2, 3, 4, 5]);
      closeOn(5);
      noteOn(6);

      expect([statusOf("parent"), statusOf("x")]).toEqual(["open", "open"]);
      expect(treeOf().nodes.get("x")?.stoppedAt).toBe("Done: a summary");
    });

    test("does not count as a return", () => {
      closedX();
      const before = readStale().limit;
      noteOn(6);

      expect(readStale().limit).toEqual(before);
    });

    test("closes again only after that many worked days from the note", () => {
      closedX();
      noteOn(6);

      for (const day of [7, 8, 9, 10])
        record(on(day), "busy-pal", "stopped", { text: `day ${day}` });
      closeOn(10);
      expect(statusOf("x")).toBe("open");

      record(on(11), "busy-pal", "stopped", { text: "day 11" });
      closeOn(11);
      expect(statusOf("x")).toBe("stale");
    });
  });

  test("can be finished, which is then what it is", () => {
    closedX();
    record(on(6), "x", "done", {});

    expect(statusOf("x")).toBe("done");
  });

  test("closes again only once it was left alone that long again", () => {
    closedX();
    record(on(6), "x", "park", {});
    closeOn(6);
    expect(statusOf("x")).toBe("open");

    for (const day of [7, 8, 9, 10, 11])
      record(on(day), "busy-pal", "stopped", { text: `day ${day}` });
    closeOn(11);
    expect(statusOf("x")).toBe("stale");
  });

  test("its return counts in the limit", () => {
    closedX();
    const before = readStale().limit;
    record(on(6), "x", "enter", {});

    expect(before.returned).toBe(0);
    expect(readStale().limit.chance).toBeGreaterThan(before.chance);
  });
});

describe("a log merged from two machines", () => {
  test("keeps an item open that the other machine had worked on before the closing", () => {
    leftAloneLongEnough();
    closeOn(5);
    record(on(4, 20), "x", "stopped", { text: "written on the other machine" });

    expect(statusOf("x")).toBe("open");
  });

  test("reads the same closing from both machines as one", () => {
    leftAloneLongEnough();
    const items = [{ node: "x", touched: on(0).toISOString() }];
    record(on(5, 12), "", "stale", { after: 5, items });
    record(on(5, 13), "", "stale", { after: 5, items });

    expect(statusOf("x")).toBe("stale");
    expect(treeOf().nodes.get("x")?.closedAsStale).toBe(on(5, 12).toISOString());
  });
});

describe("a log with lines that are off", () => {
  test("is read past a closing without items, or with one that is no item", () => {
    leftAloneLongEnough();
    appendFileSync(
      resolve(process.env.PAL_HOME ?? "", "work/progress-tree/events.jsonl"),
      [
        { type: "stale", after: 5 },
        { type: "stale", after: 5, items: [null, 3, {}] },
        { type: "stale-undone" },
        { type: "stale-undone", items: ["x"] },
      ]
        .map((line) => ({
          id: "odd",
          ts: on(5).toISOString(),
          scope: SCOPE,
          node: "",
          ...line,
        }))
        .map((line) => `${JSON.stringify(line)}\n`)
        .join("")
    );

    expect(statusOf("x")).toBe("open");
    closeOn(5);
    expect(statusOf("x")).toBe("stale");
  });

  test("counts no worked day that is still to come", () => {
    habitOfNotReturning();
    open(on(0), "x");
    projectWorkedOn([1, 2, 3, 20, 21, 22]);
    closeOn(3);

    expect(statusOf("x")).toBe("open");
  });

  test("learns nothing from a return that is still to come", () => {
    leftAloneLongEnough();
    record(on(30), "x", "enter", {});

    expect(readStale({ now: on(5, 14) }).limit.returned).toBe(0);
  });
});

test("a second pass finds nothing left to write", () => {
  leftAloneLongEnough();
  closeOn(5);
  const written = readEvents().length;

  expect(closeOn(5).items).toBe(0);
  expect(readEvents()).toHaveLength(written);
});
