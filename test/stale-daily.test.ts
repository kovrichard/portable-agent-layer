import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { runProgress } from "../src/cli/progress";
import { reload } from "../src/core/settings";
import { readEvents } from "../src/progress/progress-tree";
import { loadProgressTreeContext } from "../src/progress/progress-tree-context";
import { closeStaleItemsOncePerDay } from "../src/progress/stale-daily";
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
} from "./lib/stale-fixture";
import { freshTestDir } from "./lib/test-home";

const DAY_MS = 24 * 60 * 60 * 1000;
let folder: string;
let printed: string[];
let logSpy: ReturnType<typeof spyOn> | undefined;
let errSpy: ReturnType<typeof spyOn> | undefined;

beforeEach(() => {
  logSpy?.mockRestore();
  errSpy?.mockRestore();
  const home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  folder = resolve(home, "some-folder");
  mkdirSync(folder, { recursive: true });
  reload();
  printed = [];
  logSpy = spyOn(console, "log").mockImplementation((...a) => printed.push(a.join(" ")));
  errSpy = spyOn(console, "error").mockImplementation((...a) =>
    printed.push(a.join(" "))
  );
});

const closings = () => readEvents().filter((event) => event.type === "stale");

const firstSessionOn = (day: number, hour = 14) =>
  closeStaleItemsOncePerDay({ now: on(day, hour), session: "closer" });

function turnClosing(state: boolean): void {
  writeFileSync(
    resolve(process.env.PAL_HOME ?? "", "settings.json"),
    JSON.stringify({ dynamicContext: { closeStaleItems: state } })
  );
  reload();
}

describe("the first pass of a home", () => {
  test("closes nothing and says how many the next day's would", () => {
    leftAloneLongEnough();
    expect(firstSessionOn(5)).toEqual({ items: 41, projects: 2 });
    expect(closings()).toEqual([]);
    expect(statusOf("x")).toBe("open");

    expect(firstSessionOn(6)).toBeNull();
    expect(statusOf("x")).toBe("stale");
  });

  test("is the one that would first close something, however late that is", () => {
    open(on(0), "x");
    expect(firstSessionOn(0)).toBeNull();
    leftAloneLongEnough("y");

    expect(firstSessionOn(5)).toMatchObject({ projects: 2 });
    expect(closings()).toEqual([]);
  });

  test("is over when the log holds a closing, from this machine or another", () => {
    leftAloneLongEnough();
    record(on(4), "", "stale", { after: 5, items: [] }, { scope: "elsewhere" });

    expect(firstSessionOn(5)).toBeNull();
    expect(statusOf("x")).toBe("stale");
  });

  test("is an audited event that names what it would close", () => {
    leftAloneLongEnough();
    firstSessionOn(5);

    expect(eventsSince("work_stale", new Date(0)).map((e) => e.change)).toEqual([
      "announced",
    ]);
  });
});

describe("the daily pass", () => {
  const announcedBefore = () => {
    leftAloneLongEnough();
    firstSessionOn(4);
  };

  test("runs once a day, whatever the hour", () => {
    announcedBefore();
    firstSessionOn(5, 1);
    const first = closings().length;
    expect(first).toBeGreaterThan(0);
    open(on(0), "late");
    firstSessionOn(5, 2);
    firstSessionOn(5, 23);
    expect(closings()).toHaveLength(first);
    expect(statusOf("late")).toBe("open");

    firstSessionOn(6, 0);
    expect(statusOf("late")).toBe("stale");
  });

  test("does nothing while the setting is off, and starts with the announcement once it is on", () => {
    turnClosing(false);
    leftAloneLongEnough();
    expect(firstSessionOn(5)).toBeNull();
    expect(firstSessionOn(6)).toBeNull();
    expect(closings()).toEqual([]);

    turnClosing(true);
    expect(firstSessionOn(6)).toMatchObject({ items: 41 });
  });

  test("turned off, pal cli progress stale says so and --close refuses", async () => {
    leftAloneLongEnough();
    turnClosing(false);
    await runProgress(["stale", "--scope", SCOPE]);
    expect(printed.join("\n")).toContain(
      "Closing is turned off: pal cli settings set dynamicContext.closeStaleItems true turns it on."
    );

    expect(await runProgress(["stale", "--close", "--scope", SCOPE])).toBe(1);
    expect(statusOf("x")).toBe("open");
  });
});

describe("a session start", () => {
  const sessionStarts = (session = "starting", at = folder) =>
    loadProgressTreeContext(at, session, () => null);

  /** Counted back from today, because a session start reads the clock itself. */
  function leftAloneUntilToday(): void {
    const today = Math.floor((Date.now() - on(0, 0).getTime()) / DAY_MS);
    habitOfNotReturning();
    open(on(today - 9), "x", null, { scope: folder });
    projectWorkedOn(
      [8, 7, 6, 5, 4, 3].map((ago) => today - ago),
      folder
    );
  }

  const announcedYesterday = () =>
    closeStaleItemsOncePerDay({ now: new Date(Date.now() - DAY_MS), session: "before" });

  test("tells the announcement once, with how to look and how to stop it", () => {
    leftAloneUntilToday();
    const first = sessionStarts();

    expect(first).toContain(
      "PAL will close items nobody comes back to, from the first session of the next day on: 41 items in 2 projects as of now. Nothing is closed yet. Tell the user once: pal cli progress stale --preview --all shows them, pal cli settings set dynamicContext.closeStaleItems false turns it off."
    );
    expect(first).toContain("## Progress tree");
    expect(statusOf("x", folder)).toBe("open");
    expect(sessionStarts()).not.toContain("PAL will close");
  });

  test("tells it in a folder without any work as well", () => {
    leftAloneUntilToday();
    const empty = resolve(folder, "empty");
    mkdirSync(empty, { recursive: true });

    expect(sessionStarts("starting", empty)).toContain("PAL will close items");
  });

  test("closes what went stale the day after and tells it once, with the ways back", () => {
    leftAloneUntilToday();
    announcedYesterday();
    expect(sessionStarts()).toContain(
      "Closed as stale since last time: 1 item nobody came back to. Tell the user once: pal cli progress stale shows them and why, pal cli progress enter <id> brings one back, pal cli progress stale --undo the whole newest pass."
    );
    expect(statusOf("x", folder)).toBe("stale");
    expect(sessionStarts()).not.toContain("Closed as stale");
  });

  test("leaves the item its own session is on open, and signs the closings with that session", () => {
    leftAloneUntilToday();
    announcedYesterday();
    sessionStarts("session-x");

    expect(statusOf("x", folder)).toBe("open");
    expect(statusOf("left0", "habits")).toBe("stale");
    expect(closings().map((event) => event.session)).toEqual(["session-x"]);
  });

  test("says nothing when nothing was closed", () => {
    open(new Date(), "x", null, { scope: folder });
    expect(sessionStarts()).not.toMatch(/Closed as stale|PAL will close/);
  });
});

test("closing by hand needs no announcement", () => {
  leftAloneLongEnough();
  closeOn(5);
  expect(statusOf("x")).toBe("stale");
});
