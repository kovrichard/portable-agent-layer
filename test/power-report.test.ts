import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { formatPowers, powersCommand } from "../src/cli/mode-powers";
import { type PowerRow, powerReport } from "../src/context/power-report";
import type { Power } from "../src/core/powers";
import { reload } from "../src/core/settings";
import { appendTurn } from "../src/opinions/adaptation-turns";
import { powerUsesSince, powerUsesTable } from "../src/silver/power-uses";
import { verifySilver } from "../src/silver/silver";
import { captureConsole } from "./lib/console-capture";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const NOW = new Date("2026-12-20T12:00:00.000Z");
const PUSH_QUESTION = "Should I push it?";
const daysAgo = (days: number, minute = 0) =>
  new Date(NOW.getTime() - days * 86_400_000 + minute * 60_000);

function said(message: string, when: Date, replyEnd = "", session = "s1") {
  appendTurn({ session, message, replyEnd, reaction: "follow-up", issue: "" }, when);
}

function ran(command: string, when: Date, session = "s1") {
  appendEvent(
    "tool_call",
    { tool: "Bash" },
    { session, ts: when.toISOString(), content: { tool: "Bash", input: { command } } }
  );
}

const rowOf = (power: Power, days = 60): PowerRow =>
  powerReport(days, NOW).powers.find((row) => row.power === power) as PowerRow;

function answered(yes: number, no: number) {
  Array.from({ length: yes }, (_, i) => said("yes pls", daysAgo(5, i), PUSH_QUESTION));
  Array.from({ length: no }, (_, i) => said("no, stop", daysAgo(4, i), PUSH_QUESTION));
}

describe("power uses", () => {
  test("keeps only the commands that used a power, and rebuilds to the same table", () => {
    ran("git push", daysAgo(3));
    ran("git status", daysAgo(3));
    ran("gh pr merge 4 && git push", daysAgo(2));
    appendEvent("tool_call", { tool: "Read" }, { ts: daysAgo(2).toISOString() });

    expect(powerUsesSince(daysAgo(30)).map(({ powers }) => powers)).toEqual([
      ["push"],
      ["push", "merge"],
    ]);
    expect(powerUsesSince(daysAgo(2))).toHaveLength(1);
    expect(verifySilver(powerUsesTable)).toEqual([{ month: "2026-12", matches: true }]);
  });
});

describe("what the user answered", () => {
  test("counts yes, no and everything else, and keeps the words of a no", () => {
    answered(2, 1);
    said("why?", daysAgo(3), PUSH_QUESTION);
    said("yes pls", daysAgo(3), "Should I start the next part?");

    expect(rowOf("push")).toMatchObject({
      asked: 4,
      yes: 2,
      no: 1,
      refusals: [{ ts: daysAgo(4).toISOString(), message: "no, stop" }],
    });
    expect(rowOf("merge")).toMatchObject({ asked: 0, yes: 0, no: 0, refusals: [] });
  });

  test("leaves out what is older than the window", () => {
    said("yes", daysAgo(10), PUSH_QUESTION);

    expect(rowOf("push", 9).asked).toBe(0);
    expect(rowOf("push", 11).asked).toBe(1);
  });

  test.each([
    [26, 3, "too early"],
    [27, 3, "met"],
    [26, 4, "not met"],
  ] as const)("%i yes and %i no: %s", (yes, no, verdict) => {
    answered(yes, no);

    expect(rowOf("push").verdict).toBe(verdict);
  });
});

describe("how far back the user's word was", () => {
  test("in the last message, by a yes to the question or by naming it", () => {
    said("yes pls", daysAgo(3), PUSH_QUESTION);
    ran("git push", daysAgo(3, 1));
    said("push it again", daysAgo(3, 2));
    ran("git push", daysAgo(3, 3));

    expect(rowOf("push").used).toEqual({ lastMessage: 2, earlierMessage: 0, never: 0 });
  });

  test("only earlier in the session", () => {
    said("yes pls", daysAgo(3), PUSH_QUESTION);
    said("ci failed", daysAgo(3, 1));
    ran("git push", daysAgo(3, 2));

    expect(rowOf("push").used).toEqual({ lastMessage: 0, earlierMessage: 1, never: 0 });
  });

  test("never: another session, a later message, a no or another power do not count", () => {
    said("push it", daysAgo(3), "", "s2");
    said("no", daysAgo(3), PUSH_QUESTION);
    said("merge it", daysAgo(3, 1));
    ran("git push", daysAgo(3, 2));
    said("push it", daysAgo(3, 3));

    expect(rowOf("push").used).toEqual({ lastMessage: 0, earlierMessage: 0, never: 1 });
  });

  test("a command in a session without a labelled message counts as never", () => {
    ran("npm publish", daysAgo(3), "quiet");

    expect(rowOf("release").used.never).toBe(1);
  });

  test("reaches back 30 days at most", () => {
    ran("git push", daysAgo(31));
    ran("git push", daysAgo(5));

    expect(powerReport(60, NOW)).toMatchObject({ askedDays: 60, usedDays: 30 });
    expect(powerReport(7, NOW).usedDays).toBe(7);
    expect(rowOf("push").used.never).toBe(1);
  });
});

describe("the printed report", () => {
  test("says what was asked, answered and used, and how far the bar is", () => {
    answered(26, 4);
    said("why?", daysAgo(3), PUSH_QUESTION);
    ran("git push", daysAgo(3, 1));
    const [push, merge] = formatPowers(powerReport(60, NOW)).split("\n\n");

    expect(push.split("\n").slice(0, 3)).toEqual([
      "Push or open a pull request",
      "  Asked in 60 days: 31, answered yes 26, no 4, something else 1",
      "    no, 2026-12-16: no, stop",
    ]);
    expect(push.split("\n").slice(-2)).toEqual([
      "  Used in 30 days: 1, spoken of in your last message 0, only earlier in the session 1, never 0",
      "  Bar, at least 90% yes: not met, 87% of 30 clear answers",
    ]);
    expect(merge).toBe(
      "Merge, or push straight to main\n  Asked in 60 days: never\n  Used in 30 days: never\n  Bar: too early, 0 of 30 clear answers"
    );
  });

  test("a met bar still asks the user to read the refusals", () => {
    answered(27, 3);

    expect(formatPowers(powerReport(60, NOW))).toContain(
      "yes: met, 90% of 30 clear answers; PAL cannot tell harm, so read the refusals first"
    );
  });

  test("says that spending cannot be seen, and leaves out settling questions", () => {
    const text = formatPowers(powerReport(60, NOW));

    expect(text).toContain("Spend money\n  Asked in 60 days: never\n  Used: PAL cannot");
    expect(text).toContain("Release or deploy");
    expect(text).toContain("Delete for good");
    expect(text).not.toContain("Settle an open question");
  });
});

describe("pal cli mode powers", () => {
  const run = (args: Record<string, string | boolean>) => {
    const { log, restore } = captureConsole();

    try {
      powersCommand.run({ values: args, positionals: [] } as never);
    } finally {
      restore();
    }

    return log.join("\n");
  };

  test("covers 60 days unless told otherwise, as text or JSON", () => {
    expect(run({})).toContain("Asked in 60 days");
    expect(JSON.parse(run({ days: "7", json: true }))).toMatchObject({ askedDays: 7 });
  });

  test.each(["0", "-1", "1.5", "soon"])("refuses --days %s", (days) => {
    expect(() => run({ days })).toThrow("--days must be a whole number of days");
  });
});
