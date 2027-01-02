import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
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

const workOn = (day: number, hour = 10) =>
  record(on(day, hour), "busy-pal", "stopped", { text: `day ${day}` });

function useSettings(settings: object): void {
  writeFileSync(
    resolve(process.env.PAL_HOME ?? "", "settings.json"),
    JSON.stringify(settings)
  );
  reload();
}

const turnClosing = (state: boolean) =>
  useSettings({ dynamicContext: { closeStaleItems: state } });

const liveIn = (timezone: string) =>
  useSettings({ identity: { principal: { timezone } } });

describe("the first pass of a home", () => {
  test("closes nothing, and the next one only after a full day of work", () => {
    leftAloneLongEnough();
    expect(firstSessionOn(5, 23.8)).toEqual({ items: 41, projects: 2 });
    workOn(5, 23.9);
    expect(firstSessionOn(6, 0.2)).toBeNull();
    workOn(6);
    expect(closings()).toEqual([]);
    expect(statusOf("x")).toBe("open");

    expect(firstSessionOn(7)).toBeNull();
    expect(statusOf("x")).toBe("stale");
  });

  test("does not take a day without the user's work for one", () => {
    leftAloneLongEnough();
    firstSessionOn(5);
    record(on(6), "x", "stopped", { text: "Done: a summary", auto: true });

    for (const day of [6, 7, 8]) firstSessionOn(day);
    expect(closings()).toEqual([]);

    workOn(8);
    firstSessionOn(9);
    expect(statusOf("x")).toBe("stale");
  });

  test("does not take the day that still runs for a full one", () => {
    leftAloneLongEnough();
    firstSessionOn(5, 9);
    workOn(6);
    firstSessionOn(6, 14);

    expect(closings()).toEqual([]);
  });

  test("goes by the user's own day, not UTC's", () => {
    liveIn("America/Los_Angeles");
    leftAloneLongEnough();
    firstSessionOn(5, 15);
    workOn(6, 2);
    firstSessionOn(7, 15);
    expect(closings()).toEqual([]);

    workOn(7, 16);
    firstSessionOn(8, 15);
    expect(statusOf("x")).toBe("stale");
  });

  test("waits at least 24 hours, also over the shortest day of the year", () => {
    liveIn("Europe/Budapest");
    leftAloneLongEnough();
    const dayBeforeSummerTime = 177;
    firstSessionOn(dayBeforeSummerTime, 22.8);
    workOn(dayBeforeSummerTime + 1);
    firstSessionOn(dayBeforeSummerTime + 1, 22.1);
    expect(closings()).toEqual([]);

    firstSessionOn(dayBeforeSummerTime + 2, 22.1);
    expect(statusOf("x")).toBe("stale");
  });

  test("is made again when this machine cannot read when it was", () => {
    leftAloneLongEnough();
    firstSessionOn(5);
    const mark = resolve(process.env.PAL_HOME ?? "", "state/stale-work/announced");
    expect(existsSync(mark)).toBe(true);
    writeFileSync(mark, "");

    expect(firstSessionOn(6)).toMatchObject({ items: 41 });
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
    firstSessionOn(3);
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

  test("runs once in the user's own day, over UTC's midnight", () => {
    liveIn("America/Los_Angeles");
    leftAloneLongEnough();
    record(on(4), "", "stale", { after: 5, items: [] });
    firstSessionOn(5, 15);
    open(on(0), "late");
    firstSessionOn(6, 2);
    expect(statusOf("late")).toBe("open");

    firstSessionOn(6, 15);
    expect(statusOf("late")).toBe("stale");
  });

  test("counts an evening over UTC's midnight as one worked day", () => {
    liveIn("America/Los_Angeles");
    habitOfNotReturning();
    record(on(0), "", "stale", { after: 5, items: [] });
    open(on(0), "x");
    open(on(1, 23), "busy-pal");

    for (const day of [1, 3, 5, 7]) {
      workOn(day, 23.5);
      workOn(day + 1, 1);
    }

    firstSessionOn(9, 15);
    expect(statusOf("x")).toBe("open");

    workOn(9, 23);
    firstSessionOn(10, 15);
    expect(statusOf("x")).toBe("stale");
  });

  test("reads past a line whose time is no time", () => {
    liveIn("America/Los_Angeles");
    leftAloneLongEnough();
    record(on(4), "", "stale", { after: 5, items: [] });
    const odd = { id: "odd", ts: "some day", scope: SCOPE, node: "x", type: "enter" };
    appendFileSync(
      resolve(process.env.PAL_HOME ?? "", "work/progress-tree/events.jsonl"),
      `${JSON.stringify(odd)}\n`
    );

    firstSessionOn(5);
    expect(closings().length).toBeGreaterThan(1);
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

  test("turned off, pal cli progress stale and --preview say so and --close refuses", async () => {
    leftAloneLongEnough();
    turnClosing(false);

    for (const looking of [["stale"], ["stale", "--preview"]]) {
      printed = [];
      await runProgress([...looking, "--scope", SCOPE]);
      expect(printed.join("\n")).toContain(
        "Closing is turned off: pal cli settings set dynamicContext.closeStaleItems true turns it on."
      );
    }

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

  function announcedAndWorkedSince(): void {
    const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
    closeStaleItemsOncePerDay({ now: ago(3), session: "before" });
    record(ago(1), `busy-${folder}`, "stopped", { text: "more" }, { scope: folder });
  }

  test("tells the announcement once, with how to look and how to stop it", () => {
    leftAloneUntilToday();
    const first = sessionStarts();

    expect(first).toContain(
      "PAL will close items nobody comes back to: 41 items in 2 projects as of now. Nothing is closed yet, and nothing will be before the user has worked one more full day after this one. Tell the user once: pal cli progress stale --preview --all shows them, pal cli settings set dynamicContext.closeStaleItems false turns it off."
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

  test("closes what went stale once it was announced and tells it once, with the ways back", () => {
    leftAloneUntilToday();
    announcedAndWorkedSince();
    expect(sessionStarts()).toContain(
      "Closed as stale since last time: 1 item nobody came back to. Tell the user once: pal cli progress stale shows them and why, pal cli progress enter <id> brings one back, pal cli progress stale --undo what the newest pass closed in this project, with --all in every project."
    );
    expect(statusOf("x", folder)).toBe("stale");
    expect(sessionStarts()).not.toContain("Closed as stale");
  });

  test("leaves the item its own session is on open, and signs the closings with that session", () => {
    leftAloneUntilToday();
    announcedAndWorkedSince();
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
