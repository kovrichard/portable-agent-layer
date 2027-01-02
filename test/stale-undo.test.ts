import { beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { eventsSince } from "../src/bronze/events";
import { runProgress } from "../src/cli/progress";
import { readStale } from "../src/progress/stale-pass";
import {
  closeOn,
  leftAloneLongEnough,
  on,
  open,
  record,
  SCOPE,
  statusOf,
  treeOf,
} from "./lib/stale-fixture";
import { freshTestDir } from "./lib/test-home";

let printed: string[];
let logSpy: ReturnType<typeof spyOn> | undefined;
let errSpy: ReturnType<typeof spyOn> | undefined;

beforeEach(() => {
  logSpy?.mockRestore();
  errSpy?.mockRestore();
  setSystemTime();
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  logSpy = spyOn(console, "log").mockImplementation((...a) => printed.push(a.join(" ")));
  errSpy = spyOn(console, "error").mockImplementation((...a) =>
    printed.push(a.join(" "))
  );
});

/** The command reads the clock itself, so the clock stands at the day the test is on. */
async function undoOn(day: number, ...args: string[]): Promise<string> {
  printed = [];
  setSystemTime(on(day, 15));
  await runProgress(["stale", "--undo", ...args, "--scope", SCOPE]);

  return printed.join("\n");
}

const undo = (...args: string[]) => undoOn(5, ...args);

const projectWorksOn = (days: number[]) => {
  for (const day of days) record(on(day), "busy-pal", "stopped", { text: `day ${day}` });
};

describe("pal cli progress stale --undo", () => {
  test("opens what the newest pass closed, each item as it was", async () => {
    leftAloneLongEnough();
    open(on(0), "y");
    record(on(0), "y", "park", { stoppedAt: "half way" });
    const before = structuredClone([...treeOf().nodes]);
    closeOn(5);
    expect([statusOf("x"), statusOf("y")]).toEqual(["stale", "stale"]);

    expect(await undo()).toContain(
      "Took back the closing of 2026-10-06: 2 items are open again as they were, and stay open until someone works on them."
    );
    expect(treeOf().nodes.get("x")?.status).toBe("active");
    expect(treeOf().nodes.get("y")?.status).toBe("parked");
    expect(
      [...treeOf().nodes].map(([id, node]) => [id, { ...node, keptOpen: false }])
    ).toEqual(before);
  });

  test("is no return: the limit stays what it was", async () => {
    leftAloneLongEnough();
    closeOn(5);
    const before = readStale().limit;
    await undo("--all");

    expect(statusOf("left0", "habits")).toBe("open");
    expect(readStale().limit).toEqual(before);
  });

  test("keeps the items open until someone works on them and leaves them alone again", async () => {
    leftAloneLongEnough();
    open(on(0), "y");
    closeOn(5);
    await undo();
    projectWorksOn([6, 7, 8, 9, 10, 11, 12]);
    record(on(7, 11), "x", "stopped", { text: "further" });
    closeOn(11);
    expect([statusOf("x"), statusOf("y")]).toEqual(["open", "open"]);

    closeOn(12);
    expect([statusOf("x"), statusOf("y")]).toEqual(["stale", "open"]);
  });

  test("takes back one pass at a time, the newest first", async () => {
    leftAloneLongEnough();
    closeOn(5);
    open(on(5), "later");
    projectWorksOn([6, 7, 8, 9, 10]);
    closeOn(10);

    expect(await undoOn(10)).toContain(
      "1 item from earlier passes is still closed; the same command takes back the one before."
    );
    expect([statusOf("later"), statusOf("x")]).toEqual(["open", "stale"]);
    await undoOn(10);
    expect(statusOf("x")).toBe("open");
    expect(await undoOn(10)).toContain(
      "Nothing is closed as stale here, so nothing to take back."
    );
  });

  test("takes back this project's closings alone, or every project's with --all", async () => {
    leftAloneLongEnough();
    closeOn(5);
    const others = "40 more items in other projects: pal cli progress stale --undo --all";
    expect(await undo()).toEndWith(`\n${others}`);
    expect([statusOf("x"), statusOf("left0", "habits")]).toEqual(["open", "stale"]);
    expect(await undo()).toBe(
      `Nothing is closed as stale here, so nothing to take back.\n${others}`
    );

    const everywhere = await undo("--all");
    expect(everywhere).toContain("40 items are open again");
    expect(everywhere).not.toContain("other projects");
    expect(statusOf("left0", "habits")).toBe("open");
  });

  test("leaves an item someone already came back to as it is", async () => {
    leftAloneLongEnough();
    open(on(0), "y");
    closeOn(5);
    record(on(6), "y", "done", {});
    await undoOn(6);

    expect([statusOf("x"), statusOf("y")]).toEqual(["open", "done"]);
  });

  test("leaves the next passes nothing to write, not even what an item sits under", async () => {
    leftAloneLongEnough();
    open(on(0), "child", "x");
    closeOn(5);
    await undo();

    expect(closeOn(5, 16)).toEqual({ items: 0, projects: 0 });
  });

  test("does not reopen what another machine had finished meanwhile", () => {
    leftAloneLongEnough();
    closeOn(5);
    record(on(5, 15), "x", "done", {});
    record(on(5, 16), "", "stale-undone", {
      pass: on(5, 14).toISOString(),
      items: ["x"],
    });

    expect(statusOf("x")).toBe("done");
  });

  test("wins over the pass it takes back when that machine's clock ran ahead", async () => {
    leftAloneLongEnough();
    closeOn(5, 15.5);
    await undo("--all");
    expect([statusOf("x"), statusOf("left0", "habits")]).toEqual(["open", "open"]);

    expect(closeOn(5, 16)).toEqual({ items: 0, projects: 0 });
    expect(await undo()).toContain("nothing to take back");
  });

  describe("when two machines closed the same item", () => {
    const closedAt = (hour: number) =>
      record(on(5, hour), "", "stale", {
        after: 5,
        items: ["x", "y"].map((node) => ({ node, touched: on(0).toISOString() })),
      });
    const undoneAt = (hour: number, pass: number) =>
      record(on(5, hour), "", "stale-undone", {
        pass: on(5, pass).toISOString(),
        items: ["x"],
      });

    test.each([
      ["the other pass is the earlier one", { other: 8, named: 8.1, undone: 9 }],
      ["the other pass is the later one", { other: 8.1, named: 8, undone: 9 }],
      ["the undo's clock is between them", { other: 8, named: 8.1, undone: 8.05 }],
      ["the undo's clock is behind both", { other: 8, named: 8.1, undone: 7.8 }],
      [
        "the other pass's clock is ahead of the undo",
        { other: 9.5, named: 8, undone: 9 },
      ],
      [
        "the named pass's clock is ahead of the undo",
        { other: 8, named: 9.5, undone: 9 },
      ],
    ])("holds when %s", (_, { other, named, undone }) => {
      leftAloneLongEnough();
      open(on(0), "y");
      closedAt(other);
      closedAt(named);
      undoneAt(undone, named);

      expect([statusOf("x"), statusOf("y")]).toEqual(["open", "stale"]);
      expect(closeOn(5, 16).items).toBe(40);
    });

    test("holds when the other had later work on it, which the named pass had not seen", () => {
      leftAloneLongEnough();
      record(on(0, 12), "x", "stopped", { text: "on the other machine" });
      closedAt(8);
      record(on(5, 8.1), "", "stale", {
        after: 5,
        items: [{ node: "x", touched: on(0, 12).toISOString() }],
      });
      expect(statusOf("x")).toBe("stale");
      undoneAt(9, 8);

      expect(statusOf("x")).toBe("open");
    });
  });

  test("holds against a closing by another machine that had not seen it", async () => {
    leftAloneLongEnough();
    closeOn(5);
    await undo();
    record(on(5, 16), "", "stale", {
      after: 5,
      items: [{ node: "x", touched: on(0).toISOString() }],
    });

    expect(statusOf("x")).toBe("open");
  });

  test("is audited as the user's act", async () => {
    leftAloneLongEnough();
    closeOn(5);
    await undo();

    const undone = eventsSince("work_stale", new Date(0)).filter(
      (event) => event.change === "undone"
    );
    expect(undone).toMatchObject([{ project: SCOPE, items: 1, authority: "user" }]);
  });
});
