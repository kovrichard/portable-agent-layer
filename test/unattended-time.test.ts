import { beforeEach, describe, expect, test } from "bun:test";
import { allEventsSince, appendEvent } from "../src/bronze/events";
import { formatReport } from "../src/cli/mode";
import { unaskedReport } from "../src/context/unasked-report";
import { reload } from "../src/core/settings";
import { type DeadlineChange, logDeadlineRun } from "../src/safety/deadline-events";
import { newRun, type Run, type RunKind } from "../src/safety/run-mode";
import { deadlineRunsTable } from "../src/silver/deadline-runs";
import { verifySilver } from "../src/silver/silver";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const SWITCH = "2026-12-10T09:00:00.000Z";
const NOW = new Date("2026-12-20T09:00:00.000Z");

interface Night {
  day: string;
  minutes?: number;
  doneAfter?: number;
  picksTasks?: boolean;
  scope?: string;
  kind?: RunKind;
}

const after = (start: Date, minutes: number) =>
  new Date(start.getTime() + minutes * 60_000);

function log(change: DeadlineChange, run: Run, at: Date): void {
  logDeadlineRun(change, run, at);
}

/** A run from 21:00 UTC that is marked done after `doneAfter` minutes, or never. */
function night({
  day,
  minutes = 400,
  doneAfter,
  picksTasks = false,
  scope = "shop",
  kind = "unattended",
}: Night): void {
  const start = new Date(`2026-${day}T21:00:00.000Z`);
  const until = after(start, minutes);
  const run = newRun({ kind, scope, until, now: start, picksTasks });
  log("started", run, start);
  log("logged", run, after(start, 1));

  if (doneAfter !== undefined) log("done", run, after(start, doneAfter));
  log("ended", run, until);
}

const report = (to: string | null = null) =>
  unaskedReport("shop", { from: SWITCH, to }, null, NOW);

describe("the unused time of unattended runs", () => {
  test("is what was left at done, apart for runs that picked their own tasks", () => {
    night({ day: "12-01", doneAfter: 100 });
    night({ day: "12-02", doneAfter: 200 });
    night({ day: "12-11", doneAfter: 380, picksTasks: true });

    expect(report()).toMatchObject({
      listOnlyRuns: { runs: 2, plannedMinutes: 800, unusedMinutes: 500 },
      pickingRuns: { runs: 1, plannedMinutes: 400, unusedMinutes: 20 },
      unusedVerdict: "too-early",
    });
  });

  test("a run finished after its deadline leaves nothing unused", () => {
    night({ day: "12-11", doneAfter: 430, picksTasks: true });

    expect(report().pickingRuns).toMatchObject({ runs: 1, unusedMinutes: 0 });
  });

  test("leaves out what says nothing about it", () => {
    night({ day: "11-05", doneAfter: 1 });
    night({ day: "12-01" });
    night({ day: "12-02", doneAfter: 1, minutes: 59 });
    night({ day: "12-03", doneAfter: 1, scope: "blog" });
    night({ day: "12-04", doneAfter: 1, kind: "timebox" });
    night({ day: "12-15", doneAfter: 1 });

    const { listOnlyRuns } = report("2026-12-12T09:00:00.000Z");
    expect(listOnlyRuns).toEqual({
      runs: 0,
      plannedMinutes: 0,
      unusedMinutes: 0,
      neverDone: 1,
    });
  });

  test("a run never marked done is counted apart, and does not take the next one's", () => {
    night({ day: "12-01" });
    night({ day: "12-02", doneAfter: 300 });
    night({ day: "12-11", picksTasks: true });
    night({ day: "12-12", picksTasks: true });

    const { listOnlyRuns, pickingRuns } = report();
    expect(listOnlyRuns).toEqual({
      runs: 1,
      plannedMinutes: 400,
      unusedMinutes: 100,
      neverDone: 1,
    });
    expect(pickingRuns).toMatchObject({ runs: 0, neverDone: 2 });
    expect(formatReport(report())[4]).toBe(
      "Unattended time left unused, approved list only: 25% (100 of 400 min, 1 run, 1 never marked done); own tasks after it: no finished run yet, 2 never marked done"
    );
  });

  test("a run still before its deadline is not one that was never marked done", () => {
    night({ day: "12-19", minutes: 800, picksTasks: true });

    expect(report().pickingRuns.neverDone).toBe(0);
  });

  test("a run of exactly an hour counts, also when it started as the period ended", () => {
    night({ day: "12-11", minutes: 60, doneAfter: 45 });

    expect(report("2026-12-11T21:00:00.000Z").listOnlyRuns).toEqual({
      runs: 1,
      plannedMinutes: 60,
      unusedMinutes: 15,
      neverDone: 0,
    });
  });

  test("two machines on one project, synced in any order, each keep their own runs", () => {
    const step = (machine: string, change: string, time: string, minutesLeft: number) =>
      appendEvent(
        "deadline_run",
        { kind: "unattended", change, minutesLeft },
        {
          ts: `2026-12-01T${time}:00.000Z`,
          project: "shop",
          attribution: { machine },
        }
      );
    step("laptop", "done", "22:30", 10);
    step("laptop", "started", "21:00", 100);
    step("desktop", "started", "21:30", 200);
    step("desktop", "done", "23:00", 110);

    expect(report().listOnlyRuns).toEqual({
      runs: 2,
      plannedMinutes: 300,
      unusedMinutes: 120,
      neverDone: 0,
    });
  });

  test("done twice is one run", () => {
    night({ day: "12-01", doneAfter: 100 });
    const start = new Date("2026-12-01T21:00:00.000Z");
    const run = newRun({
      kind: "unattended",
      scope: "shop",
      until: after(start, 400),
      now: start,
    });
    log("done", run, after(start, 390));

    expect(report().listOnlyRuns).toMatchObject({ runs: 1, unusedMinutes: 300 });
  });

  test("the table extends with new runs to what a build from bronze gives", () => {
    night({ day: "12-01", doneAfter: 100 });
    report();
    night({ day: "12-02", doneAfter: 100 });

    expect(report().listOnlyRuns.runs).toBe(2);
    expect(verifySilver(deadlineRunsTable).every(({ matches }) => matches)).toBe(true);
  });
});

test("a run's events carry the run's project wherever they were logged, and none for a folder", () => {
  night({ day: "12-01", scope: "shop" });
  night({ day: "12-02", scope: "/work/unregistered" });

  const projects = allEventsSince(new Date("2026-11-30T00:00:00Z"))
    .filter((e) => e.type === "deadline_run" && e.change === "started")
    .map((e) => e.project);
  expect(projects).toEqual(["shop", null]);
});
