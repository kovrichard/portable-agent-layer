import { beforeEach, describe, expect, test } from "bun:test";
import { eventsSince } from "../src/bronze/events";
import { readEvents, type WorkEvent } from "../src/progress/progress-tree";
import { closeStaleItemsOncePerDay, readStale } from "../src/progress/stale-items";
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
    expect(closeOn(4).limit.days).toBe(5);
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
    "opening something under it": () => open(on(6), "new", "x"),
    "parking it": () => record(on(6), "x", "park", {}),
  };

  for (const [what, comeBack] of Object.entries(returns)) {
    test(`comes back with its notes by ${what}`, () => {
      closedX();
      comeBack();
      const back = treeOf().nodes.get("x");

      expect(statusOf("x")).toBe("open");
      expect(back?.closedAsStale).toBeNull();
      expect(back?.decisions[0]?.text).toBe("keep it small");
    });
  }

  test("is picked up by the session at its project's root that records on it", () => {
    closedX();
    record(on(6), "x", "stopped", { text: "again" }, { session: "newcomer" });

    expect(treeOf(SCOPE, "newcomer").active).toBe("x");
  });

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

  test("is not brought back by what PAL writes by itself", () => {
    closedX();
    const note = { text: "Done: a summary", auto: true } as const;
    record(on(6), "x", "stopped", note);
    record(on(6), "x", "stopped", note, { session: "newcomer" });
    record(on(6), "x", "pr-settled", {
      ref: "#1",
      state: "merged",
      at: on(6).toISOString(),
    });

    expect(statusOf("x")).toBe("stale");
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

describe("when it runs", () => {
  const closedOn = (day: number) =>
    closeStaleItemsOncePerDay({ now: on(day, 14), session: "closer" });

  test("once a day, at the first session's start", () => {
    leftAloneLongEnough();
    closedOn(5);
    const first = closings().length;
    open(on(0), "late");
    closedOn(5);
    expect(closings()).toHaveLength(first);
    expect(statusOf("late")).toBe("open");

    closedOn(6);
    expect(statusOf("late")).toBe("stale");
  });

  test("a second pass finds nothing left to write", () => {
    leftAloneLongEnough();
    closeOn(5);
    const written = readEvents().length;

    expect(closeOn(5).closed).toBe(0);
    expect(readEvents()).toHaveLength(written);
  });
});
