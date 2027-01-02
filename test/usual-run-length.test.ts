import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { appendFileSync, readFileSync } from "node:fs";
import { allEventsSince } from "../src/bronze/events";
import { contentFor } from "../src/bronze/evidence";
import { unattendedCommand } from "../src/cli/run-mode";
import { reload, settingsPath } from "../src/core/settings";
import { scopeOf } from "../src/progress/progress-tree";
import { recordRunEstimate, runEstimatesFile } from "../src/safety/run-estimates";
import {
  agendaRequest,
  describeRun,
  newRun,
  type Run,
  readRun,
} from "../src/safety/run-mode";
import { usualRunLength } from "../src/safety/usual-run-length";
import { type Command, runCommand } from "../src/tools/lib/command";
import { freshTestDir } from "./lib/test-home";

let printed: string[];
let errors: string[];

beforeEach(() => {
  mock.restore();
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  process.env.PAL_AGENT = "claude";
  reload();
  printed = [];
  errors = [];
  spyOn(console, "log").mockImplementation((...args) => printed.push(args.join(" ")));
  spyOn(console, "error").mockImplementation((...args) => errors.push(args.join(" ")));
});

const START = new Date("2026-12-10T21:00:00.000Z");
const minutesIn = (minutes: number) => new Date(START.getTime() + minutes * 60_000);

interface PastRun {
  scope?: string;
  took: number | null;
  guess?: number | null;
  available?: number;
  tasks?: number;
}

/** A finished run with a guess of 100 minutes, so `took` is also its share in percent. */
function pastRun({
  scope = "shop",
  took,
  guess = 100,
  available = 600,
  tasks = 4,
}: PastRun): void {
  const run = newRun({
    kind: "unattended",
    scope,
    now: START,
    until: minutesIn(available),
    estimateMinutes: guess,
    tasks: Array.from({ length: tasks }, (_, i) => `task ${i + 1}`),
  });
  recordRunEstimate(run, took === null ? null : minutesIn(took));
}

const pastRuns = (scope: string, ...took: number[]) => {
  for (const minutes of took) pastRun({ scope, took: minutes });
};

describe("how long past runs took next to their estimate", () => {
  test("says nothing without history", () => {
    expect(usualRunLength("shop")).toBeNull();
  });

  test("says nothing while there are too few runs for a middle and a range", () => {
    pastRuns("shop", 20, 30);
    expect(usualRunLength("shop")).toBeNull();
  });

  test("gives the middle and the middle half of this project's runs", () => {
    pastRuns("shop", 10, 20, 30, 40, 90);
    expect(usualRunLength("shop")).toBe(
      "Past runs here usually took 30% of their estimate, half of them between 20% and 40% (5 runs that ended before their deadline). Say this next to your estimate in the agenda; the estimate itself stays as you gave it."
    );
  });

  test("uses all projects while this one has too few runs, and says so", () => {
    pastRuns("bank", 50, 60, 70);
    pastRuns("shop", 20);
    expect(usualRunLength("shop")).toBe(
      "Past runs in all your projects usually took 55% of their estimate, half of them between 35% and 65% (4 runs that ended before their deadline). This project has too few runs of its own to go by. Say this next to your estimate in the agenda; the estimate itself stays as you gave it."
    );
    expect(usualRunLength("new-project")).toContain("in all your projects");
  });

  test("uses this project's runs once they are closer to each other than to the rest", () => {
    pastRuns("bank", 80, 85, 90, 95, 99);
    pastRuns("shop", 20, 21, 22);
    expect(usualRunLength("shop")).toContain("here usually took 21% of");
  });

  test("keeps to all projects while this one's runs say less about each other than the rest does", () => {
    pastRuns("bank", 38, 39, 40, 41, 42);
    pastRuns("shop", 10, 40, 160);
    expect(usualRunLength("shop")).toContain("in all your projects usually took 40% of");
  });

  test("leaves out runs the deadline ended: too little was left for one more of their tasks", () => {
    pastRuns("shop", 20, 30, 40);
    pastRun({ took: 200, available: 200 });
    pastRun({ took: 200, available: 230 });
    pastRun({ took: 200, available: 190 });
    expect(usualRunLength("shop")).toContain("took 30% of");
    expect(usualRunLength("shop")).toContain("(3 runs");

    pastRun({ took: 200, available: 260 });
    expect(usualRunLength("shop")).toContain("(4 runs");
  });

  test("leaves out runs that never finished, had no estimate or took no whole minute", () => {
    pastRuns("shop", 20, 30, 40);
    pastRun({ took: null });
    pastRun({ took: 50, guess: null });
    pastRun({ took: 0 });
    appendFileSync(runEstimatesFile(), "not json\n");
    expect(usualRunLength("shop")).toContain("(3 runs");
  });
});

const unattended = (...args: string[]): Promise<number> =>
  runCommand(unattendedCommand as Command, args, ["pal", "cli", "unattended"]);

const scope = () => scopeOf(process.cwd());
const stored = () => readRun(scope()) as Run;

const startNight = (...extra: string[]) =>
  unattended("start", "--for", "8h", "--estimate", "45m", "--task", "a", ...extra);

describe("pal cli unattended start", () => {
  test("prints it between the run and the request for the agenda, and keeps the estimate", async () => {
    pastRuns(scope(), 10, 20, 30);
    const before = readFileSync(runEstimatesFile(), "utf-8");
    expect(await startNight()).toBe(0);
    expect(printed).toEqual([
      describeRun(stored()),
      usualRunLength(scope()) as string,
      agendaRequest(),
    ]);
    expect(stored().estimateMinutes).toBe(45);
    expect(readFileSync(runEstimatesFile(), "utf-8")).toBe(before);
  });

  test("prints nothing about it without history", async () => {
    await startNight();
    expect(printed).toEqual([describeRun(stored()), agendaRequest()]);
  });
});

describe("pal cli unattended log --task", () => {
  const logged = () =>
    allEventsSince(new Date(Date.now() - 60_000)).filter(
      (e) => e.type === "deadline_run" && e.change === "logged"
    );

  test("records which task an entry belongs to, so its first and last entry time it", async () => {
    await startNight("--task", "b", "--fallback", "c");
    await unattended("log", "--task", "2", "started");
    await unattended("log", "Decision: keep the old name");
    await unattended("log", "--task", "2", "done, 12 tests");
    await unattended("log", "--task", "3", "fallback started");

    expect(logged().map((e) => e.task)).toEqual([2, undefined, 2, 3]);
    expect(contentFor(logged()[0]?.id as string)).toMatchObject({ entry: "started" });
    expect(describeRun(stored())).toMatch(/ - \d\d:\d\d \[2\] started\n/);
    expect(describeRun(stored())).toMatch(/ - \d\d:\d\d Decision: keep/);
  });

  test("numbers the fallbacks on from the tasks, so one number means one thing", async () => {
    await startNight("--task", "b", "--fallback", "c");
    expect(describeRun(stored())).toContain("  1. a\n  2. b\nFallbacks:\n  3. c");
  });

  test.each(["0", "4", "x", "1.5", "-1"])("refuses the number %p", async (number) => {
    await startNight("--task", "b", "--fallback", "c");
    expect(await unattended("log", `--task=${number}`, "started")).toBe(1);
    expect(errors.join("\n")).toContain(
      `--task takes the number of a task in \`pal cli unattended status\`, 1 to 3, not "${number}"`
    );
    expect(stored().log).toEqual([]);
  });

  test("gives a task the run picked itself the next free number", async () => {
    appendFileSync(settingsPath(), JSON.stringify({ mode: { default: "proactive" } }));
    reload();
    await startNight();
    expect(await unattended("log", "--task", "3", "started")).toBe(1);
    expect(await unattended("log", "--task", "2", "picked: lint")).toBe(0);
    expect(await unattended("log", "--task", "3", "picked: docs")).toBe(0);
    expect(logged().map((e) => e.task)).toEqual([2, 3]);
  });

  test("is asked for by the rules of every run", async () => {
    await startNight();
    expect(stored().rules.join("\n")).toContain("pal cli unattended log --task <n>");
  });
});
