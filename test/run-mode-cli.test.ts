import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { allEventsSince, appendEvent } from "../src/bronze/events";
import { contentFor } from "../src/bronze/evidence";
import { minimumCommand, timeboxCommand, unattendedCommand } from "../src/cli/run-mode";
import { reload, settingsPath } from "../src/core/settings";
import { scopeOf } from "../src/progress/progress-tree";
import {
  type RunEstimateRecord,
  runEstimateRecord,
  runEstimatesFile,
} from "../src/safety/run-estimates";
import {
  agendaRequest,
  DEFAULT_UNATTENDED_RULES,
  describeRun,
  GIT_RULE,
  latestEndLabel,
  newRun,
  PICKS_TASKS_IN_AGENDA,
  PICKS_TASKS_RULES,
  type Run,
  readRun,
  unattendedRules,
  untilLabel,
  writeRun,
} from "../src/safety/run-mode";
import { runModeRefusal, unattendedStopReason } from "../src/safety/run-mode-gate";
import { type Command, runCommand } from "../src/tools/lib/command";
import { freshTestDir, outsideRepoHome } from "./lib/test-home";

const RUN_SESSION = "night-session";
let printed: string[];
let errors: string[];

beforeEach(() => {
  mock.restore();
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
  process.env.PAL_AGENT = "claude";
  process.env.CLAUDE_CODE_SESSION_ID = RUN_SESSION;
  printed = [];
  errors = [];
  spyOn(console, "log").mockImplementation((...args) => printed.push(args.join(" ")));
  spyOn(console, "error").mockImplementation((...args) => errors.push(args.join(" ")));
});

function timebox(...args: string[]): Promise<number> {
  return runCommand(timeboxCommand, args, ["pal", "cli", "timebox"]);
}

function unattended(...args: string[]): Promise<number> {
  return runCommand(unattendedCommand as Command, args, ["pal", "cli", "unattended"]);
}

function setMode(mode: "reactive" | "proactive"): void {
  writeFileSync(settingsPath(), JSON.stringify({ mode: { default: mode } }));
  reload();
}

function stored(): Run | null {
  return readRun(scopeOf(process.cwd()));
}

function startNight(...extra: string[]): Promise<number> {
  return unattended("start", "--for", "8h", "--estimate", "45m", "--task", "t", ...extra);
}

function estimateRecords(): RunEstimateRecord[] {
  const file = runEstimatesFile();
  if (!existsSync(file)) return [];

  return readFileSync(file, "utf-8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as RunEstimateRecord);
}

describe("pal cli timebox", () => {
  test("start stores the box with its task and report, and says when it ends", async () => {
    expect(
      await timebox("start", "--for", "15m", "--task", "research", "--report", "r.md")
    ).toBe(0);
    const run = stored();
    expect(run).toMatchObject({ kind: "timebox", task: "research", report: "r.md" });
    expect(printed).toEqual([
      `Time box set: ends at ${untilLabel(run as Run)}. After that only \`pal cli\` and report edits run.`,
    ]);
  });

  test("start refuses a second box and keeps the first", async () => {
    await timebox("start", "--for", "15m", "--task", "first");
    expect(await timebox("start", "--for", "5m")).toBe(1);
    expect(errors.join("\n")).toContain("A timebox run until");
    expect(errors.join("\n")).toContain("is already on here; end it first");
    expect(stored()?.task).toBe("first");
  });

  test("start refuses a duration it cannot read", async () => {
    expect(await timebox("start", "--for", "7x")).toBe(1);
    expect(errors.join("\n")).toContain('Not a duration: "7x"');
    expect(stored()).toBeNull();
  });

  test("status prints the box", async () => {
    await timebox("start", "--for", "15m");
    printed = [];
    expect(await timebox("status")).toBe(0);
    expect(printed).toEqual([describeRun(stored() as Run)]);
  });

  test("status and end report a missing box", async () => {
    expect(await timebox("status")).toBe(1);
    expect(await timebox("end")).toBe(1);
    expect(errors).toEqual([
      `No timebox run in ${scopeOf(process.cwd())}.`,
      `No timebox run in ${scopeOf(process.cwd())}.`,
    ]);
  });

  test("end clears the box and names when it was due", async () => {
    await timebox("start", "--for", "15m");
    const label = untilLabel(stored() as Run);
    printed = [];
    expect(await timebox("end")).toBe(0);
    expect(printed).toEqual([`Ended the timebox run that was due at ${label}.`]);
    expect(stored()).toBeNull();
  });
});

describe("pal cli unattended", () => {
  test("start needs at least one approved task", async () => {
    expect(await unattended("start", "--for", "8h", "--estimate", "1h")).toBe(1);
    expect(errors.join("\n")).toContain("give each approved task with --task");
    expect(stored()).toBeNull();
  });

  test("start needs an estimate it can read", async () => {
    expect(await unattended("start", "--for", "8h", "--task", "t")).toBe(1);
    expect(errors.join("\n")).toContain(
      "give how long the tasks and fallbacks will take with --estimate"
    );
    expect(
      await unattended("start", "--for", "8h", "--task", "t", "--estimate", "x")
    ).toBe(1);
    expect(errors.join("\n")).toContain('Not a duration: "x"');
    expect(stored()).toBeNull();
  });

  test("start stores tasks, fallbacks and the default rules plus extras, and prints them", async () => {
    const code = await unattended(
      "start",
      "--for",
      "8h",
      "--estimate",
      "1h30m",
      "--task",
      "fix parser",
      "--task",
      "add tests",
      "--fallback",
      "lint",
      "--rule",
      "no downloads",
      "--report",
      "report.md"
    );
    expect(code).toBe(0);
    const run = stored() as Run;
    expect(run).toMatchObject({
      kind: "unattended",
      tasks: ["fix parser", "add tests"],
      fallbacks: ["lint"],
      rules: [...DEFAULT_UNATTENDED_RULES, GIT_RULE, "no downloads"],
      report: "report.md",
      estimateMinutes: 90,
    });
    expect(printed).toEqual([describeRun(run), agendaRequest()]);
  });

  test.each(["1", "4"])("start lets %s subagents run and status says so", async (n) => {
    expect(await startNight("--subagents", n)).toBe(0);
    expect(stored()?.subagents).toBe(Number(n));
    expect(stored()?.rules).toEqual(unattendedRules(true, [], false, Number(n)));
    printed = [];
    expect(await unattended("status")).toBe(0);
    expect(printed.join("\n")).toContain(`Subagents: up to ${n} at a time`);
  });

  test("start allows no subagent unless told to, and status says nothing of them", async () => {
    await startNight();
    expect(stored()).not.toHaveProperty("subagents");
    await unattended("status");
    expect(printed.join("\n")).not.toContain("Subagents:");
  });

  test.each(["0", "5", "-1", "2.5", "two", ""])(
    "start refuses %p subagents and starts nothing",
    async (n) => {
      expect(await startNight(`--subagents=${n}`)).toBe(1);
      expect(errors.join("\n")).toContain(
        `--subagents takes a whole number from 1 to 4, not "${n}"; leave it out to allow none`
      );
      expect(stored()).toBeNull();
    }
  );

  test.each(["end", "start"])("%s forgets the slots of the run before", async (verb) => {
    const launch = { tool: "Agent", isolation: "worktree" };
    const here = process.cwd();
    await startNight("--subagents", "1");
    expect(runModeRefusal(launch, here)).toBeNull();

    if (verb === "end") await unattended("end");
    else writeRun({ ...(stored() as Run), until: new Date(0).toISOString() });
    await startNight("--subagents", "1");
    expect(runModeRefusal(launch, here)).toBeNull();
    expect(runModeRefusal(launch, here)).toContain("1 of 1 subagents");
  });

  test("a time box is not an unattended run", async () => {
    await timebox("start", "--for", "15m");
    expect(await unattended("status")).toBe(1);
    expect(await unattended("done")).toBe(1);
    expect(await unattended("log", "x")).toBe(1);
    expect(stored()?.kind).toBe("timebox");
  });

  test("log appends timestamped entries", async () => {
    await startNight();
    printed = [];
    const before = Date.now();
    await unattended("log", "parser", "fixed");
    await unattended("log", "tests added");
    const after = Date.now();
    expect(printed).toEqual(["Logged (1 entries).", "Logged (2 entries)."]);
    const log = stored()?.log ?? [];
    expect(log.map((l) => l.entry)).toEqual(["parser fixed", "tests added"]);

    for (const { at } of log) {
      expect(Date.parse(at)).toBeGreaterThanOrEqual(before);
      expect(Date.parse(at)).toBeLessThanOrEqual(after);
    }
  });

  test("done marks the run done and keeps it until the user is back", async () => {
    await startNight();
    printed = [];
    expect(await unattended("done")).toBe(0);
    expect(stored()?.done).toBe(true);
    expect(printed).toEqual([
      "Marked done: the agent may stop. The run ends when the user is back.",
    ]);
  });

  test("end clears the run", async () => {
    await startNight();
    expect(await unattended("end")).toBe(0);
    expect(stored()).toBeNull();
  });
});

describe("an unattended run in a proactive project", () => {
  const PICKED = [...unattendedRules(false, [], true), GIT_RULE];

  beforeEach(() => setMode("proactive"));

  test("carries the rules for picking its own tasks, and none that forbids it", async () => {
    await startNight();
    expect(stored()).toMatchObject({ picksTasks: true, rules: PICKED });
    expect(PICKED).toEqual(expect.arrayContaining(PICKS_TASKS_RULES));
    expect(PICKED.join("\n")).not.toContain("Do only the approved tasks");
  });

  test("rules prints them before the start, with what the agenda has to say", async () => {
    expect(await unattended("rules")).toBe(0);
    expect(printed.join("\n")).toBe(
      [
        "Rules of an unattended run here:",
        ...PICKED.map((rule, i) => `  ${i + 1}. ${rule}`),
        PICKS_TASKS_IN_AGENDA,
      ].join("\n")
    );
    expect(stored()).toBeNull();
  });

  test("start asks for the agenda last, with the tasks the run would pick", async () => {
    await startNight();
    expect(printed.at(-1)).toBe(agendaRequest(true));
    expect(agendaRequest(true)).toEndWith(PICKS_TASKS_IN_AGENDA);
  });

  test("a reactive project hears nothing of it", async () => {
    setMode("reactive");
    await unattended("rules");
    await startNight();
    expect(printed.at(-1)).toBe(agendaRequest());
    expect(agendaRequest()).toContain(
      "Before the first task, write the agenda to the user"
    );
    expect(stored()?.rules).toEqual([...DEFAULT_UNATTENDED_RULES, GIT_RULE]);
    expect(stored()?.picksTasks).toBeUndefined();
    expect(printed.join("\n")).not.toMatch(/picks? (?:its|your) own/);
  });

  test("outside git, where nothing undoes a picked task, it keeps to the approved ones", async () => {
    spyOn(process, "cwd").mockReturnValue(outsideRepoHome(import.meta.file));
    await startNight();
    expect(stored()?.rules).toEqual(DEFAULT_UNATTENDED_RULES);
    expect(stored()?.picksTasks).toBeUndefined();
  });

  test("done before the deadline is refused until it says why", async () => {
    await startNight();
    expect(await unattended("done")).toBe(1);
    expect(await unattended("done", "--early", " ")).toBe(1);
    expect(errors.join("\n")).toContain("480 min are left");
    expect(stored()?.done).toBe(false);
    expect(estimateRecords()).toEqual([]);

    expect(await unattended("done", "--early", "every ticket needs the user")).toBe(0);
    expect(stored()?.done).toBe(true);
    expect(estimateRecords()).toEqual([
      expect.objectContaining({
        picksTasks: true,
        doneEarly: "every ticket needs the user",
      }),
    ]);
  });

  test("done at the deadline needs no reason", async () => {
    await startNight();
    writeRun({ ...(stored() as Run), until: new Date().toISOString() });
    expect(await unattended("done")).toBe(0);
    expect(estimateRecords()[0]).toMatchObject({ picksTasks: true, doneEarly: null });
  });

  test("a run keeps the rules it was approved with when the mode changes under it", async () => {
    await startNight();
    setMode("reactive");
    expect(await unattended("done")).toBe(1);
    await unattended("end");

    await startNight();
    setMode("proactive");
    expect(unattendedStopReason(process.cwd())).toContain(
      "or a fallback when none is left"
    );
    expect(await unattended("done")).toBe(0);
  });

  test("bronze says which runs picked their own tasks, and why one ended early", async () => {
    await startNight();
    await unattended("done", "--early", "nothing left");
    const events = allEventsSince(new Date(Date.now() - 60_000)).filter(
      (e) => e.type === "deadline_run"
    );
    expect(events.map((e) => [e.change, e.picksTasks])).toEqual([
      ["started", true],
      ["done", true],
    ]);
    expect(contentFor(events[1]?.id as string)).toMatchObject({ early: "nothing left" });
  });
});

describe("a time box or unattended run in bronze", () => {
  const runEvents = () =>
    allEventsSince(new Date(Date.now() - 60_000)).filter(
      (e) => e.type === "deadline_run"
    );
  const textOf = (id: string) => contentFor(id);

  test("an unattended run's decisions stay readable after it ends", async () => {
    await startNight();
    await unattended("log", "parser fixed");
    unattendedStopReason(process.cwd());
    await unattended("done");
    await unattended("end");

    const events = runEvents();
    expect(events.map((e) => e.change)).toEqual([
      "started",
      "logged",
      "blocked",
      "done",
      "ended",
    ]);
    expect(events[0]).toMatchObject({ kind: "unattended", estimateMin: 45 });
    expect(events[2]).toMatchObject({ blocks: 1, logEntries: 1 });
    expect(textOf(events[0]?.id as string)).toMatchObject({ tasks: ["t"] });
    expect(textOf(events[1]?.id as string)).toMatchObject({ entry: "parser fixed" });
    expect(stored()).toBeNull();
  });

  test("a time box records its start with its task, and its end", async () => {
    await timebox("start", "--for", "15m", "--task", "triage");
    await timebox("end");

    const events = runEvents();
    expect(events.map((e) => [e.kind, e.change])).toEqual([
      ["timebox", "started"],
      ["timebox", "ended"],
    ]);
    expect(textOf(events[0]?.id as string)).toMatchObject({ task: "triage" });
  });
});

describe("estimated against actual time", () => {
  test("done records the estimate next to the minutes it took, once", async () => {
    await startNight();
    const run = stored() as Run;
    await unattended("log", "parser fixed");
    const before = Date.now();
    await unattended("done");
    await unattended("done");
    await unattended("end");
    const records = estimateRecords();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      kind: "unattended",
      scope: run.scope,
      startedAt: run.startedAt,
      until: run.until,
      estimateMinutes: 45,
      finished: true,
      actualMinutes: 0,
      tasks: ["t"],
      fallbacks: [],
      logEntries: 1,
      picksTasks: false,
      doneEarly: null,
    });
    expect(Date.parse(records[0].finishedAt as string)).toBeGreaterThanOrEqual(before);
  });

  test("done stores what the run did, read off the event log", async () => {
    await startNight();
    const here = process.cwd();
    const call = (tool: string, outcome: string, session: string | null, cwd: string) =>
      appendEvent("tool_call", { tool, outcome }, { session, cwd });
    call("Bash", "ok", RUN_SESSION, here);
    call("Edit", "failed", RUN_SESSION, "/elsewhere");
    call("Read", "ok", "someone-else", here);
    call("Write", "ok", null, here);
    call("Grep", "ok", null, "/elsewhere");
    await unattended("done");
    expect(estimateRecords()[0]).toMatchObject({
      stopBlocks: 0,
      stats: {
        complete: true,
        sessions: 1,
        toolCalls: 3,
        toolCallsFailed: 1,
        byTool: { Bash: 1, Edit: 1, Write: 1 },
      },
    });
  });

  test("the run keeps every session that worked on it", async () => {
    await startNight();
    process.env.CLAUDE_CODE_SESSION_ID = "after-a-restart";
    await unattended("log", "resumed");
    await unattended("log", "again");
    expect(stored()?.sessions).toEqual([RUN_SESSION, "after-a-restart"]);
  });

  test("a run ended before it was done is recorded as unfinished", async () => {
    await startNight();
    await unattended("end");
    expect(estimateRecords()).toEqual([
      expect.objectContaining({
        estimateMinutes: 45,
        finished: false,
        finishedAt: null,
        actualMinutes: null,
      }),
    ]);
  });

  test("a time box records nothing", async () => {
    await timebox("start", "--for", "15m");
    await timebox("end");
    expect(estimateRecords()).toEqual([]);
  });

  test("the minutes taken run from the start to done", () => {
    const run = newRun({
      kind: "unattended",
      scope: "s",
      now: new Date("2026-10-31T16:00:00Z"),
      until: new Date("2026-10-31T20:00:00Z"),
    });
    expect(runEstimateRecord(run, new Date("2026-10-31T17:14:40Z")).actualMinutes).toBe(
      75
    );
  });
});

describe("pal cli minimum", () => {
  const GOAL = "a migration plan the team can follow";
  const BAR = "failure modes: each step has a rollback, checked by a skeptic pass";

  function minimum(...args: string[]): Promise<number> {
    return runCommand(minimumCommand as Command, args, ["pal", "cli", "minimum"]);
  }

  function startFloor(): Promise<number> {
    return minimum("start", "--for", "30m", "--goal", GOAL, "--bar", BAR, "--bar", "b2");
  }

  function minimumEvents() {
    return allEventsSince(new Date(Date.now() - 60_000)).filter(
      (e) => e.type === "minimum_run"
    );
  }

  test("start stores the goal and bar, prints them and records the start", async () => {
    expect(await startFloor()).toBe(0);
    expect(stored()).toMatchObject({
      kind: "minimum",
      goal: GOAL,
      bar: [BAR, "b2"],
      rounds: [],
      sessions: [RUN_SESSION],
    });
    expect(printed.join("\n")).toContain(BAR);
    expect(printed.join("\n")).toContain("pal cli minimum round");
    expect(minimumEvents()).toMatchObject([{ change: "started", bar: 2, floorMin: 30 }]);
  });

  test("start needs a goal and at least one bar dimension", async () => {
    expect(await minimum("start", "--for", "30m", "--bar", BAR)).toBe(1);
    expect(await minimum("start", "--for", "30m", "--goal", GOAL)).toBe(1);
    expect(errors.join("\n")).toContain("--goal");
    expect(errors.join("\n")).toContain("--bar");
    expect(stored()).toBeNull();
  });

  test("start refuses while another run is on", async () => {
    await timebox("start", "--for", "15m");
    expect(await startFloor()).toBe(1);
    expect(errors.join("\n")).toContain("A timebox run until");
  });

  test("round appends the pass and records it", async () => {
    await startFloor();
    printed = [];
    expect(
      await minimum("round", "--scores", "fm: 6/10", "--weakest", "step 3", "--did", "x")
    ).toBe(0);
    expect(printed).toEqual(["Round 1 logged."]);
    expect(stored()?.rounds).toMatchObject([
      { scores: "fm: 6/10", weakest: "step 3", did: "x" },
    ]);
    expect(minimumEvents().map((e) => [e.change, e.rounds])).toEqual([
      ["started", 0],
      ["round", 1],
    ]);
  });

  test("round needs every field and a minimum run", async () => {
    await startFloor();
    expect(await minimum("round", "--scores", "s", "--weakest", "w")).toBe(1);
    expect(errors.join("\n")).toContain("--did");
    await minimum("end");
    errors = [];
    expect(await minimum("round", "--scores", "s", "--weakest", "w", "--did", "d")).toBe(
      1
    );
    expect(errors).toEqual([`No minimum run in ${scopeOf(process.cwd())}.`]);
  });

  test("status prints the run", async () => {
    await startFloor();
    printed = [];
    expect(await minimum("status")).toBe(0);
    expect(printed).toEqual([describeRun(stored() as Run)]);
  });

  test("end before the floor clears the run and records it as early", async () => {
    await startFloor();
    printed = [];
    expect(await minimum("end")).toBe(0);
    expect(printed[0]).toContain("Ended the minimum run before its floor");
    expect(stored()).toBeNull();
    expect(minimumEvents().at(-1)).toMatchObject({ change: "ended", early: true });
  });

  test("end leaves another kind of run alone", async () => {
    await timebox("start", "--for", "15m");
    expect(await minimum("end")).toBe(1);
    expect(stored()?.kind).toBe("timebox");
  });

  test("a reactive project hears nothing of going on past the floor", async () => {
    await startFloor();
    expect(stored()?.latestEnd).toBeUndefined();
    expect(printed.join("\n")).not.toContain("After the floor");
    expect(printed.join("\n")).not.toContain("Before the first pass");
    expect(minimumEvents()[0]).not.toHaveProperty("missed");
  });

  describe("in a proactive project", () => {
    const TARGETS = ["--bar", "clarity: 9/10, reread", "--bar", "proof: 8/10, sources"];

    function startPassing(...bar: string[]): Promise<number> {
      return minimum("start", "--for", "30m", "--goal", GOAL, ...bar);
    }

    function round(scores: string): Promise<number> {
      return minimum("round", "--scores", scores, "--weakest", "w", "--did", "d");
    }

    beforeEach(() => setMode("proactive"));

    test("start sets the latest end to twice the floor and has the user told", async () => {
      expect(await startPassing(...TARGETS)).toBe(0);
      const run = stored() as Run;
      const minutes = (iso = "") =>
        (Date.parse(iso) - Date.parse(run.startedAt)) / 60_000;
      expect(Math.round(minutes(run.until))).toBe(30);
      expect(Math.round(minutes(run.latestEnd))).toBe(60);
      expect(printed.join("\n")).toEndWith(
        `\nBefore the first pass, write to the user in one short message, because they may still be there to object: the goal, the bar, the floor, and that the run goes on after it while a score is under its target, until ${latestEndLabel(run)} at the latest. Any message from them after the floor ends it.`
      );
      expect(minimumEvents()).toMatchObject([{ change: "started", missed: 2 }]);
    });

    test("start refuses a bar without a target out of ten, naming it", async () => {
      expect(await startPassing("--bar", "proof: 8/10, sources", "--bar", BAR)).toBe(1);
      expect(errors.join("\n")).toContain(`Without one: ${BAR}`);
      expect(stored()).toBeNull();
    });

    test("round refuses scores that leave a dimension out", async () => {
      await startPassing(...TARGETS);
      expect(await round("clarity: 6/10, evidence: 9/10")).toBe(1);
      expect(errors.join("\n")).toContain('--scores lacks "proof: n/10"');
      expect(stored()?.rounds).toEqual([]);
      expect(await round("clarity: 9/10, proof: 7/10")).toBe(0);
      expect(minimumEvents().at(-1)).toMatchObject({ change: "round", missed: 1 });
    });

    test("end says what was missed and keeps the reason", async () => {
      await startPassing(...TARGETS);
      await round("clarity: 9/10, proof: 7/10");
      expect(await minimum("end", "--why", " ")).toBe(1);
      expect(stored()).not.toBeNull();
      printed = [];
      expect(await minimum("end", "--why", "the sources are paywalled")).toBe(0);
      expect(printed[0]).toEndWith("Targets missed: proof is at 7/10 (target 8/10).");
      const ended = minimumEvents().at(-1);
      expect(ended).toMatchObject({ change: "ended", missed: 1 });
      expect(contentFor(ended?.id as string)).toMatchObject({
        why: "the sources are paywalled",
      });
    });

    test("a mode changed during the run does not change the run", async () => {
      await startPassing(...TARGETS);
      setMode("reactive");
      expect(await round("clarity: 6/10")).toBe(1);
      expect(stored()?.latestEnd).toBeDefined();
    });
  });
});
