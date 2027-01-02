import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { forget } from "../src/bronze/evidence";
import {
  formatChecks,
  skillChecksCommand,
  skillLabelCommand,
} from "../src/cli/skill-checks";
import { labelSuggestion, skillCheckReport } from "../src/context/skill-check-report";
import { reload } from "../src/core/settings";
import { runCommand } from "../src/tools/lib/command";
import { captureConsole } from "./lib/console-capture";
import { freshTestDir } from "./lib/test-home";

const NOW = new Date("2026-11-30T12:00:00.000Z");
let uses = 0;

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

/** One check, `daysAgo` days before NOW; with a change, it is a fault of the skill. */
function checked(
  skill: string,
  daysAgo: number,
  change = "",
  more: Record<string, unknown> = {}
): string {
  const ts = new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString();
  const input = { command: "orchard push" };
  const source = appendEvent(
    "tool_call",
    { tool: "Bash", outcome: "failed" },
    { ts, content: { tool: "Bash", input, reason: "unknown command" } }
  );

  return appendEvent(
    "skill_check",
    {
      skill,
      use: `u${uses++}`,
      outcome: "judged",
      due: "new",
      followed: change ? "no" : "yes",
      useful: "yes",
      cause: change ? "skill" : "none",
      suggested: change !== "",
      evidence: { failed: 2, missing: 0, corrected: 1 },
      costUsd: 0.04,
      ...more,
    },
    {
      ts,
      content: {
        step: change && "Run push",
        quoted: change ? { id: source, ts, piece: 0, at: 15, length: 15 } : null,
        suggestion: change,
      },
    }
  ) as string;
}

const report = (days = 60, skill?: string) => skillCheckReport(days, skill, NOW);

async function run(command: typeof skillChecksCommand, ...args: string[]) {
  const { log, error, restore } = captureConsole();

  try {
    const code = await runCommand(command, args, ["pal", "cli", "skill"]);

    return { code, out: log.join("\n"), err: error.join("\n") };
  } finally {
    restore();
  }
}

describe("pal cli skill checks", () => {
  /** The command's window ends now, not at NOW. */
  const beforeToday = (days: number) => days - (Date.now() - NOW.getTime()) / 86_400_000;
  const show = (...args: string[]) => run(skillChecksCommand, ...args);

  test("shows the last sixty days, or the days and the skill asked for", async () => {
    checked("older", beforeToday(50), "a");
    checked("newer", beforeToday(0.5), "b");
    const shown = async (...args: string[]) =>
      (await show(...args)).out.match(/^\w+(?=: 1 use looked at)/gm);

    expect(await shown()).toEqual(["newer", "older"]);
    expect(await shown("--days", "1")).toEqual(["newer"]);
    expect(await shown("older")).toEqual(["older"]);
  });

  test("prints every check as JSON when asked", async () => {
    checked("pages", beforeToday(1), "a");
    const { code, out } = await show("--json");

    expect(code).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ days: 60, skills: [{ skill: "pages" }] });
  });

  test.each(["0", "1.5", "week"])("refuses a window of %s days", async (days) => {
    const { code, err } = await show("--days", days);

    expect(code).toBe(1);
    expect(err).toContain("--days must be a whole number of days");
  });

  test("names all that was counted, except what never ran", () => {
    const evidence = { missing: 1, failed: 2, retried: 3, corrected: 4, deviated: 5 };
    checked("pages", 1, "a", { evidence: { ...evidence, unused: 6 } });

    expect(formatChecks(report())).toContain(
      "; counted: missing 1, failed 2, retried 3, corrected 4, deviated 5\n"
    );
  });
});

describe("pal cli skill label", () => {
  const label = (...args: string[]) => run(skillLabelCommand, ...args);

  test("records what the user said of a suggestion, and the bar counts it", async () => {
    const [first, second, third] = ["a", "b", "c"].map((text) =>
      checked("pages", 1, text)
    );
    const { code, out } = await label(first, "right");
    await label(second, "right");
    await label(third, "wrong");

    expect([code, out]).toEqual([0, `Recorded: ${first} was right`]);
    expect(report().labelled).toEqual({ right: 2, wrong: 1 });
    expect(formatChecks(report())).toContain("2 right of 3");
    expect(formatChecks(report())).toContain(", you said wrong");
  });

  test("refuses another word, and an id no suggestion has", async () => {
    const id = checked("pages", 1, "a");
    const other = await label(id, "maybe");
    const unknown = await label("nothing", "right");

    expect([other.code, unknown.code]).toEqual([1, 1]);
    expect(other.err).toContain("say right or wrong");
    expect(unknown.err).toContain("no single suggestion starts with nothing");
    expect(report().labelled).toEqual({ right: 0, wrong: 0 });
  });
});

describe("the checks of each skill", () => {
  test("the skill with the newest suggestion first, its suggestions newest first", () => {
    checked("fine", 0);
    checked("older", 9, "a");
    checked("newer", 8, "b");
    checked("newer", 2, "c");
    checked("newer", 1, "", { outcome: "not-due", costUsd: null });
    const { skills } = report();

    expect(skills.map((s) => [s.skill, s.uses, s.judged])).toEqual([
      ["newer", 3, 2],
      ["older", 1, 1],
      ["fine", 1, 1],
    ]);
    expect(skills[0].suggestions.map((s) => s.suggestion)).toEqual(["c", "b"]);
    expect(skills[0].costUsd).toBeCloseTo(0.08);
  });

  test("a use checked twice is one use, told by its first check, and costs what both did", () => {
    checked("pages", 2, "first", { use: "same" });
    checked("pages", 1, "second", { use: "same" });
    const [pages] = report().skills;

    expect([pages.uses, pages.suggestions.map((s) => s.suggestion)]).toEqual([
      1,
      ["first"],
    ]);
    expect(pages.costUsd).toBeCloseTo(0.08);
  });

  test("only the days and the skill asked for", () => {
    checked("old", 90, "a");
    checked("one", 1);
    checked("two", 1);

    expect(report().skills).toHaveLength(2);
    expect(report(60, "one").skills.map((s) => s.skill)).toEqual(["one"]);
  });

  test("a refused answer is no suggestion, and a forgotten check is not shown", () => {
    checked("pages", 1, "made up", { outcome: "refused", suggested: false });
    forget(checked("pages", 2, "forget me"));
    const [pages] = report().skills;

    expect(pages.uses).toBe(1);
    expect(pages.suggestions).toEqual([]);
  });
});

describe("the bar before it may speak", () => {
  test("counts the user's newest word on each suggestion", () => {
    const first = checked("pages", 1, "a");
    const second = checked("pages", 2, "b");
    expect(labelSuggestion(first.slice(0, 8), "wrong")).toBe(true);
    labelSuggestion(first, "right");
    labelSuggestion(second, "wrong");

    expect(report()).toMatchObject({
      labelled: { right: 1, wrong: 1 },
      verdict: "too early",
    });
    expect(report().skills[0].suggestions[0].label).toBe("right");
  });

  test("takes only one suggestion at a time, and no check without one", () => {
    checked("pages", 1, "a");
    checked("pages", 2, "b");
    const clean = checked("pages", 3);

    expect(labelSuggestion("", "right")).toBe(false);
    expect(labelSuggestion(clean, "right")).toBe(false);
  });
});

describe("what the command prints", () => {
  test("each suggestion with its line, its proof and what code counted", () => {
    const id = checked("pages", 1, "Replace push with publish.");
    checked("fine", 2);

    expect(formatChecks(report()).split("\n")).toEqual([
      "pages: 1 use looked at, 1 judged by a model, 1 suggestion, $0.04",
      `  2026-11-29  ${id.slice(0, 8)}  followed: no, useful: yes; counted: failed 2, corrected 1`,
      "    change: Replace push with publish.",
      '    at: "Run push"',
      '    because: "unknown command"',
      "",
      "fine: 1 use looked at, 1 judged by a model, 0 suggestions, $0.04",
      "",
      "In shadow: no skill is changed; the feedback row only asks you whether a suggestion is right. Before PAL may do more, 20 suggestions you labelled must be at least 90% right: too early, 0 right of 0.",
    ]);
  });

  test("says so when nothing was checked", () => {
    expect(formatChecks(report(7))).toStartWith(
      "No skill use was checked in the last 7 days."
    );
  });
});
