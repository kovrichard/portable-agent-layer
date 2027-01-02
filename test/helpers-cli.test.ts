import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent, contentDir, eventsSince, parseLines } from "../src/bronze/events";
import { forget, unforget } from "../src/bronze/evidence";
import { formatHelpers, helpersCommand } from "../src/cli/helpers";
import { helperReport } from "../src/progress/helpers";
import {
  appendEvent as appendProgress,
  readTree,
  scopeOf,
} from "../src/progress/progress-tree";
import { helperJobsTable, helperRunsTable } from "../src/silver/helper-runs";
import { readSilver, verifySilver } from "../src/silver/silver";
import { runCommand } from "../src/tools/lib/command";
import { captureConsole } from "./lib/console-capture";
import { freshTestDir } from "./lib/test-home";

const SCOPE = scopeOf(process.cwd());
const NOW = new Date("2026-12-20T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  process.env.PAL_AGENT = "claude";
  process.env.CLAUDE_CODE_SESSION_ID = "s1";
});

async function helpers(...args: string[]) {
  const { log, error, restore } = captureConsole();

  try {
    const code = await runCommand(helpersCommand, args, ["pal", "cli", "helpers"]);

    return { code, out: log.join("\n"), err: error.join("\n") };
  } finally {
    restore();
  }
}

const open = (id: string, title: string, parent: string | null = null) =>
  appendProgress(SCOPE, id, "open", { title, parent });

const finish = (id: string) => appendProgress(SCOPE, id, "done", {});

const recorded = () => eventsSince("helper_run", new Date(0));

const valid = ["--role", "checker", "--job", "Check the undo path", "--result", "kept"];

interface Ran {
  role?: string;
  job?: string;
  result?: string;
  found?: number;
  serious?: number;
  node?: string | null;
  task?: string | null;
  session?: string | null;
  when?: Date;
}

let jobs = 0;

function ran({ job, session = "s1", when = daysAgo(1), ...fields }: Ran): string {
  const id = appendEvent(
    "helper_run",
    { role: "checker", result: "kept", node: "n1", task: "n1", ...fields },
    { session, ts: when.toISOString(), content: { job: job ?? `job ${++jobs}` } }
  );

  return String(id);
}

interface Started {
  session?: string | null;
  outcome?: string;
  tool?: string;
}

function started(
  description: string,
  tokens: number | null,
  { session = "s1", outcome = "ok", tool = "Agent" }: Started = {}
) {
  appendEvent(
    "tool_call",
    { tool, outcome, subagentTokens: tokens },
    {
      session,
      ts: daysAgo(1).toISOString(),
      content: { tool, input: { description, prompt: "long" } },
    }
  );
}

const report = (days: number | null = null) => helperReport(days, NOW);

describe("pal cli helpers record", () => {
  test("writes one event on the active item, and the job only as text", async () => {
    open("n1", "Undo for imports");
    const { code, out } = await helpers("record", ...valid, "--found", "3");
    const [event] = recorded();

    expect(code).toBe(0);
    expect(out).toBe(
      `Recorded checker, kept, on Undo for imports [n1].\nTake it back with: pal cli evidence forget ${event.id}`
    );
    expect(recorded()).toMatchObject([
      {
        role: "checker",
        result: "kept",
        found: 3,
        serious: 0,
        node: "n1",
        task: "n1",
        session: "s1",
      },
    ]);
    expect(event).not.toHaveProperty("job");
    expect(parseLines(`${contentDir()}/${event.ts.slice(0, 7)}.jsonl`)).toEqual([
      expect.objectContaining({ id: event.id, job: "Check the undo path" }),
    ]);
  });

  test("names the topmost item above the active one as the task", async () => {
    open("epic", "Undo for imports");
    open("part", "The command", "epic");
    open("detail", "Its flags", "part");
    await helpers("record", ...valid);

    expect(recorded()).toMatchObject([{ node: "detail", task: "epic" }]);
  });

  test("after the item is done it still lands there, and opens nothing", async () => {
    open("n1", "Undo for imports");
    finish("n1");
    const { out } = await helpers("record", ...valid);

    expect(out).toStartWith("Recorded checker, kept, on Undo for imports [n1].");
    expect(recorded()).toMatchObject([{ node: "n1", task: "n1" }]);
    expect(readTree(SCOPE).nodes.size).toBe(1);
  });

  test("lands on the item this session worked on last, not on another session's", async () => {
    open("n1", "First");
    open("n2", "Second", null);
    finish("n2");
    appendProgress(SCOPE, "n1", "decide", { text: "keep it" });
    appendProgress(SCOPE, "n1", "park", {});
    process.env.CLAUDE_CODE_SESSION_ID = "s2";
    open("n3", "Someone else's");
    process.env.CLAUDE_CODE_SESSION_ID = "s1";
    await helpers("record", ...valid);

    expect(recorded()).toMatchObject([{ node: "n1" }]);
  });

  test("a pull request that settles in the background is no work of the session", async () => {
    open("n1", "Old work");
    finish("n1");
    open("n2", "This work");
    finish("n2");
    appendProgress(SCOPE, "n1", "pr-settled", {
      ref: "#1",
      state: "merged",
      at: NOW.toISOString(),
    });
    await helpers("record", ...valid);

    expect(recorded()).toMatchObject([{ node: "n2" }]);
  });

  test("in a session that touched no item it is kept without one, and opens nothing", async () => {
    const { code, out } = await helpers("record", ...valid);

    expect(code).toBe(0);
    expect(out).toStartWith("Recorded checker, kept, on no item of the progress tree.");
    expect(recorded()).toMatchObject([{ node: null, task: null }]);
    expect(readTree(SCOPE).nodes.size).toBe(0);
  });

  test("a helper without --found is no checker, and its event says nothing of findings", async () => {
    await helpers("record", ...valid);

    expect(recorded()[0]).not.toHaveProperty("found");
    expect(recorded()[0]).not.toHaveProperty("serious");
  });

  test("keeps one spelling of a role", async () => {
    await helpers("record", "--role", "Checker", "--job", "x", "--result", "redone");

    expect(recorded()).toMatchObject([{ role: "checker", result: "redone" }]);
  });

  test.each([
    ["a role of two words", ["--role", "fact checker"], "--role must be one word"],
    ["a role too long to store", ["--role", "x".repeat(65)], "--role must be one word"],
    ["an empty job", ["--job", "  "], "--job is required"],
    [
      "an unknown result",
      ["--result", "good"],
      "--result must be kept, redone or dropped",
    ],
    ["a negative count", ["--found=-1"], "--found must be a whole number"],
    ["an empty count", ["--found", ""], "--found must be a whole number"],
    ["a blank count", ["--found", "1", "--serious", " "], "--serious must be a whole"],
    ["serious without found", ["--serious", "1"], "--serious needs --found"],
    ["more serious than found", ["--found", "1", "--serious", "2"], "at most --found"],
  ])("refuses %s and records nothing", async (_, args, message) => {
    const { code, err } = await helpers("record", ...valid, ...args);

    expect(code).toBe(1);
    expect(err).toContain(message);
    expect(recorded()).toEqual([]);
  });

  test.each(["--role", "--job", "--result"])(
    "refuses a call without %s",
    async (flag) => {
      const at = valid.indexOf(flag);
      const { code, err } = await helpers("record", ...valid.toSpliced(at, 2));

      expect(code).toBe(1);
      expect(err).toContain(flag);
      expect(recorded()).toEqual([]);
    }
  );
});

describe("what the report counts", () => {
  test("per role: uses, results, and findings only where they were counted", () => {
    ran({ found: 3, serious: 1 });
    ran({ found: 0, serious: 0, result: "dropped" });
    ran({});
    ran({ role: "writer", result: "redone" });

    expect(report().roles).toEqual([
      expect.objectContaining({
        role: "checker",
        used: 3,
        kept: 2,
        redone: 0,
        dropped: 1,
        checks: 2,
        found: 3,
        serious: 1,
      }),
      expect.objectContaining({ role: "writer", used: 1, redone: 1, checks: 0 }),
    ]);
  });

  test("only the days asked for", () => {
    ran({ when: daysAgo(40), role: "writer" });
    ran({ when: daysAgo(2) });

    expect(report(30).roles.map(({ role }) => role)).toEqual(["checker"]);
    expect(report().roles).toHaveLength(2);
  });

  test("a window longer than time itself reads all of them", async () => {
    ran({ when: daysAgo(40) });
    const { code, out } = await helpers("report", "--days", "99999999999");

    expect(code).toBe(0);
    expect(out).toContain("checker: used 1");
  });

  test("its tables rebuild to the same from bronze, and hold no other tool call", () => {
    started("Check the undo path", 40_000);
    ran({ job: "Check the undo path" });
    appendEvent(
      "tool_call",
      { tool: "Bash", outcome: "ok" },
      {
        ts: daysAgo(1).toISOString(),
        content: { tool: "Bash", input: { description: "List files" } },
      }
    );

    for (const table of [helperRunsTable, helperJobsTable])
      expect(verifySilver(table as typeof helperRunsTable)).toEqual([
        { month: "2026-12", matches: true },
      ]);
    expect(readSilver(helperRunsTable)).toHaveLength(2);
    expect(readSilver(helperJobsTable).size).toBe(2);
  });
});

describe("the tokens of a helper", () => {
  const tokens = () => {
    const [{ tokens, tokensKnownFor }] = report().roles;

    return [tokens, tokensKnownFor];
  };

  test("come from the one subagent call with its job, in its session", () => {
    started("Check the undo path", 40_000);
    started("Check the import", 20_000, { tool: "Task" });
    started("Check the undo path", 999, { session: "another" });
    ran({ job: "check the undo  path" });
    ran({ job: "Check the import" });
    ran({ job: "Named otherwise" });

    expect(tokens()).toEqual([60_000, 2]);
  });

  test("stay unknown when two calls had that job", () => {
    started("Check the undo path", 10_000);
    started("Check the undo path", 30_000);
    ran({ job: "Check the undo path" });

    expect(tokens()).toEqual([0, 0]);
  });

  test("stay unknown when the second of two calls ran in the background", () => {
    started("Check the undo path", 10_000);
    started("Check the undo path", null);
    ran({ job: "Check the undo path" });

    expect(tokens()).toEqual([0, 0]);
  });

  test("are not counted twice when two helpers had that job", () => {
    started("Check the undo path", 10_000);
    ran({ job: "Check the undo path", task: "t1" });
    ran({ job: "Check the undo path", task: "t2" });

    expect(tokens()).toEqual([0, 0]);
  });

  test("come from the call that ran when one before it was refused", () => {
    started("Check the undo path", null, { outcome: "denied" });
    started("Check the undo path", 30_000);
    ran({ job: "Check the undo path" });

    expect(tokens()).toEqual([30_000, 1]);
  });

  test("stay unknown for a call and a helper that both lack a session or a job", () => {
    const at = { session: "s1", ts: daysAgo(1).toISOString() };
    appendEvent("tool_call", { tool: "Agent", outcome: "ok", subagentTokens: 7 }, at);
    appendEvent("helper_run", { role: "checker", result: "kept", node: "n1" }, at);
    started("a job", 7, { session: null });
    ran({ job: "a job", session: null });

    expect(tokens()).toEqual([0, 0]);
  });
});

describe("a helper recorded more than once", () => {
  test("is one helper: a clean re-check erases no finding, and the newest result stands", () => {
    started("Check the undo path", 10_000);
    ran({ job: "Check the undo path", found: 3, serious: 2, when: daysAgo(3) });
    ran({
      job: "check the undo path",
      result: "dropped",
      found: 0,
      serious: 0,
      when: daysAgo(2),
    });

    expect(report().roles).toMatchObject([
      {
        used: 1,
        kept: 0,
        dropped: 1,
        checks: 1,
        found: 3,
        serious: 2,
        tokensKnownFor: 1,
      },
    ]);
    expect(report().killCriterion).toMatchObject({ tasks: 1, foundIn: 1 });
    expect(recorded()).toHaveLength(2);
  });

  test("counts a higher number that came later, and one round without a count", () => {
    ran({ job: "Check the undo path", found: 1, serious: 0, when: daysAgo(4) });
    ran({ job: "Check the undo path", found: 4, serious: 1, when: daysAgo(3) });
    ran({ job: "Check the undo path", when: daysAgo(2) });

    expect(report().roles).toMatchObject([{ used: 1, checks: 1, found: 4, serious: 1 }]);
  });

  test("is no checker when no round had a count", () => {
    ran({ job: "Write the guide" });
    ran({ job: "Write the guide" });

    expect(report().roles).toMatchObject([{ used: 1, checks: 0 }]);
  });

  test("has the newest result whatever order the log has them in", () => {
    ran({ job: "Check the undo path", result: "redone", when: daysAgo(2) });
    ran({ job: "Check the undo path", result: "kept", when: daysAgo(3) });

    expect(report().roles).toMatchObject([{ used: 1, redone: 1, kept: 0 }]);
  });

  test("is one helper also when another item of the task was active", () => {
    ran({ job: "Check the undo path", node: "part", found: 2 });
    ran({ job: "Check the undo path", node: "n1", found: 0 });

    expect(report().roles).toMatchObject([{ used: 1, found: 2 }]);
  });

  test.each([
    ["another role", { role: "writer" }],
    ["another job", { job: "Check the import" }],
    ["another task", { task: "n2" }],
    ["no task", { node: null, task: null }],
  ])("is not the helper with %s", (_, other) => {
    ran({ job: "Check the undo path" });
    ran({ job: "Check the undo path", ...other });

    const used = report().roles.reduce((total, role) => total + role.used, 0);
    expect(used).toBe(2);
  });

  test("without a task is one helper only within its session", () => {
    const onNone = { job: "Check the undo path", node: null, task: null };
    ran({ ...onNone, session: "s1" });
    ran({ ...onNone, session: "s1" });
    ran({ ...onNone, session: "s2" });

    expect(report().roles).toMatchObject([{ used: 2 }]);
  });

  test("is out of the report once forgotten, and back once unforgotten", () => {
    ran({ found: 2 });
    const wrong = ran({ found: 7 });
    forget(wrong);
    expect(report().roles).toMatchObject([{ used: 1, found: 2 }]);

    unforget(wrong);
    expect(report().roles).toMatchObject([{ used: 2, found: 9 }]);
  });

  test("a number that was too high is corrected by forgetting its record", () => {
    forget(ran({ job: "Check the undo path", found: 7, when: daysAgo(3) }));
    ran({ job: "Check the undo path", found: 2, when: daysAgo(2) });

    expect(report().roles).toMatchObject([{ used: 1, found: 2 }]);
  });
});

describe("the kill criterion", () => {
  const checkedTasks = (count: number, found: number, from = 20) =>
    Array.from({ length: count }, (_, i) =>
      ran({ task: `t${from}-${i}`, found, serious: 0, when: daysAgo(from - i) })
    );

  test("is too early before five tasks with a checker, whatever was found", () => {
    checkedTasks(4, 2);
    ran({ task: "t20-0", found: 1 });
    ran({ task: "builder only", role: "writer" });

    expect(report().killCriterion).toEqual({
      tasks: 4,
      foundIn: 4,
      verdict: "too early",
    });
  });

  test("counts a task once, however many of its items had a checker", async () => {
    open("epic", "One task");

    for (const part of ["a", "b", "c", "d", "e"]) {
      open(part, part, "epic");
      await helpers("record", ...valid, "--found", "0");
      finish(part);
    }

    expect(recorded()).toHaveLength(5);
    expect(report().killCriterion).toMatchObject({ tasks: 1, verdict: "too early" });
  });

  test("counts the records of a session without an item as one task", () => {
    ran({ node: null, task: null, session: "s1", found: 0 });
    ran({ node: null, task: null, session: "s1", found: 0 });
    ran({ node: null, task: null, session: "s2", found: 0 });

    expect(report().killCriterion).toMatchObject({ tasks: 2 });
  });

  test("is met when checkers found nothing in five tasks, and is about checkers alone", () => {
    checkedTasks(5, 0);

    expect(report().killCriterion).toEqual({ tasks: 5, foundIn: 0, verdict: "met" });
    expect(formatHelpers(report())).toEndWith(
      "Kill criterion, checkers find nothing in the newest 5 tasks that had one: met, so tell the user that checkers stopped paying. Tasks judged: 5, with findings: 0."
    );
  });

  test("is not met when one of the newest five had a finding", () => {
    checkedTasks(5, 0);
    ran({ task: "t20-3", found: 2, serious: 1 });

    expect(report().killCriterion).toEqual({ tasks: 5, foundIn: 1, verdict: "not met" });
    expect(formatHelpers(report())).toEndWith(
      "not met. Tasks judged: 5, with findings: 1."
    );
  });

  test("is not held up by a finding older than the newest five tasks", () => {
    checkedTasks(5, 0);
    ran({ task: "long ago", found: 9, when: daysAgo(90) });

    expect(report().killCriterion).toEqual({ tasks: 5, foundIn: 0, verdict: "met" });
  });

  test("judges the same tasks whatever window the report has", () => {
    checkedTasks(5, 0);
    ran({ role: "writer", when: daysAgo(1) });

    expect(report(3)).toMatchObject({
      roles: [{ role: "writer" }],
      killCriterion: { tasks: 5, verdict: "met" },
    });
  });
});

describe("pal cli helpers report", () => {
  test("is what the command shows by default", async () => {
    expect((await helpers()).out).toBe("No helpers ever recorded.");
    expect((await helpers("--days", "7")).out).toBe("No helpers of the last 7 days.");
  });

  test("says how each role did", () => {
    started("Check the undo path", 40_000);
    ran({ job: "Check the undo path", found: 3, serious: 1 });
    ran({ found: 0, serious: 0 });
    ran({ role: "writer", node: "n2", result: "redone" });

    expect(formatHelpers(report(30))).toBe(
      [
        "Helpers of the last 30 days:",
        "checker: used 2, kept 2, redone 0, dropped 0",
        "  Checks: 2, found what was missed: 3 (1.5 per check), serious: 1 (0.5 per check)",
        "  Tokens: 40000 each, known for 1 of 2",
        "writer: used 1, kept 0, redone 1, dropped 0",
        "  Checks: none",
        "  Tokens: not known",
        "Kill criterion, checkers find nothing in the newest 5 tasks that had one: too early. Tasks judged: 1, with findings: 1.",
      ].join("\n")
    );
  });

  test("prints JSON, and refuses a window that is no number of days", async () => {
    await helpers("record", ...valid, "--found", "1");

    expect(JSON.parse((await helpers("report", "--json")).out)).toMatchObject({
      days: null,
      roles: [{ role: "checker", used: 1, found: 1 }],
      killCriterion: { verdict: "too early" },
    });
    expect((await helpers("report", "--days", "0")).err).toContain(
      "--days must be a whole number of at least 1"
    );
  });
});
