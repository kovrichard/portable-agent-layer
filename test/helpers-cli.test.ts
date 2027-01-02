import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent, contentDir, eventsSince, parseLines } from "../src/bronze/events";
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

const open = (id: string, title: string) =>
  appendProgress(SCOPE, id, "open", { title, parent: null });

const recorded = () => eventsSince("helper_run", new Date(0));

const valid = ["--role", "checker", "--job", "Check the undo path", "--result", "kept"];

interface Ran {
  role?: string;
  job?: string;
  result?: string;
  found?: number;
  serious?: number;
  node?: string;
  session?: string | null;
  when?: Date;
}

function ran({ job = "a job", session = "s1", when = daysAgo(1), ...fields }: Ran) {
  appendEvent(
    "helper_run",
    { role: "checker", result: "kept", node: "n1", ...fields },
    { session, ts: when.toISOString(), content: { job } }
  );
}

function started(
  description: string,
  tokens: number | null,
  session: string | null = "s1"
) {
  appendEvent(
    "tool_call",
    { tool: "Agent", subagentTokens: tokens },
    {
      session,
      ts: daysAgo(1).toISOString(),
      content: { tool: "Agent", input: { description, prompt: "long" } },
    }
  );
}

const report = (days: number | null = null) => helperReport(days, NOW);

describe("pal cli helpers record", () => {
  test("writes one event on the active item, and the job only as text", async () => {
    open("n1", "Undo for imports");
    const { code, out } = await helpers("record", ...valid, "--found", "3");

    expect(code).toBe(0);
    expect(out).toBe("Recorded checker, kept, on Undo for imports [n1].");
    expect(recorded()).toMatchObject([
      {
        role: "checker",
        result: "kept",
        found: 3,
        serious: 0,
        node: "n1",
        session: "s1",
      },
    ]);
    expect(recorded()[0]).not.toHaveProperty("job");
    expect(parseLines(`${contentDir()}/${recorded()[0].ts.slice(0, 7)}.jsonl`)).toEqual([
      expect.objectContaining({ id: recorded()[0].id, job: "Check the undo path" }),
    ]);
  });

  test("with no active item it opens the session's own, as a decision does", async () => {
    await helpers("record", ...valid);
    await helpers("record", ...valid);

    const { active, nodes } = readTree(SCOPE);
    expect(nodes.size).toBe(1);
    expect(recorded().map(({ node }) => node)).toEqual([active, active]);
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
    ["serious without found", ["--serious", "1"], "--serious needs --found"],
    ["more serious than found", ["--found", "1", "--serious", "2"], "at most --found"],
  ])("refuses %s and records nothing", async (_, args, message) => {
    const { code, err } = await helpers("record", ...valid, ...args);

    expect(code).toBe(1);
    expect(err).toContain(message);
    expect(recorded()).toEqual([]);
    expect(readTree(SCOPE).nodes.size).toBe(0);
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

  test("tokens of the subagent call with the same job in the same session", () => {
    started("Check the undo path", 40_000);
    started("Check the import", 20_000);
    started("Check the undo path", 999, "another session");
    started("In the background", null);
    ran({ job: "check the undo  path" });
    ran({ job: "Check the import" });
    ran({ job: "In the background" });
    ran({ job: "Named otherwise" });

    expect(report().roles[0]).toMatchObject({
      used: 4,
      tokens: 60_000,
      tokensKnownFor: 2,
    });
  });

  test("a call and a helper that both lack a session or a job are no match", () => {
    appendEvent(
      "tool_call",
      { tool: "Agent", subagentTokens: 7 },
      { session: "s1", ts: daysAgo(1).toISOString() }
    );
    appendEvent(
      "helper_run",
      { role: "checker", result: "kept", node: "n1" },
      { session: "s1", ts: daysAgo(1).toISOString() }
    );
    started("a job", 7, null);
    ran({ session: null });

    expect(report().roles[0]).toMatchObject({ used: 2, tokensKnownFor: 0 });
  });

  test("only the days asked for", () => {
    ran({ when: daysAgo(40), role: "writer" });
    ran({ when: daysAgo(2) });

    expect(report(30).roles.map(({ role }) => role)).toEqual(["checker"]);
    expect(report().roles).toHaveLength(2);
  });

  test("its tables rebuild to the same from bronze, and hold no other tool call", () => {
    started("Check the undo path", 40_000);
    ran({ job: "Check the undo path" });
    appendEvent(
      "tool_call",
      { tool: "Bash" },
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

describe("the kill criterion", () => {
  const checkedTasks = (count: number, found: number) =>
    Array.from({ length: count }, (_, i) => ran({ node: `n${i}`, found, serious: 0 }));

  test("is too early before five tasks with a checker, whatever was found", () => {
    checkedTasks(4, 2);
    ran({ node: "n0", found: 1 });
    ran({ node: "n9", role: "writer" });

    expect(report().killCriterion).toEqual({
      tasks: 4,
      foundIn: 4,
      verdict: "too early",
    });
  });

  test("is met when checkers found nothing in five tasks", () => {
    checkedTasks(5, 0);

    expect(report().killCriterion).toEqual({ tasks: 5, foundIn: 0, verdict: "met" });
    expect(formatHelpers(report())).toEndWith(
      "Kill criterion, checkers find nothing in 5 tasks: met, so drop the helpers. Tasks with a checker: 5, with findings: 0."
    );
  });

  test("is not met as soon as one of them found something", () => {
    checkedTasks(5, 0);
    ran({ node: "n3", found: 2, serious: 1 });

    expect(report().killCriterion).toEqual({ tasks: 5, foundIn: 1, verdict: "not met" });
    expect(formatHelpers(report())).toEndWith(
      "not met. Tasks with a checker: 5, with findings: 1."
    );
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
        "  Tokens: not in the log",
        "Kill criterion, checkers find nothing in 5 tasks: too early. Tasks with a checker: 1, with findings: 1.",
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
