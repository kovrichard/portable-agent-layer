import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { columns, hbar, sparkline } from "../src/cli/ui/chart";
import { createStyle } from "../src/cli/ui/style";
import { wrappedLines } from "../src/cli/wrapped";
import { compact, richWrappedLines, type Wrapped } from "../src/cli/wrapped-render";
import { budapestHome } from "./lib/wrapped-events";

beforeEach(() => {
  budapestHome(import.meta.file);
});

const style = createStyle({ rich: true, color: "none", unicode: true, width: 100 });
const ascii = createStyle({ rich: true, color: "none", unicode: false, width: 100 });
const plain = createStyle({ rich: false, color: "none", unicode: true, width: 100 });

const never = (names: string[], installed: number) => ({
  names,
  installed,
  since: "2026-01-05",
});

function wrapped(): Wrapped {
  return {
    year: 2026,
    machines: [
      { name: "desk", sessions: 9000, apiEquivalent: 900 },
      { name: "laptop", sessions: 3345, apiEquivalent: 334.5 },
    ],
    totals: {
      projects: 3,
      sessions: 12_345,
      commits: 42,
      tokens: 2_500_000_000,
      callsWithoutTokens: 0,
      cost: { apiEquivalent: 1234.5, unpriced: 0, paid: null },
    },
    records: {
      projectsRegisteredInADay: null,
      commitsInADay: { value: 9, label: "2026-03-02" },
      longestProject: null,
      longestStreak: { value: 12, label: "2026-03-01 → 2026-03-12" },
      longestAgentRun: null,
      mostExpensiveTurn: null,
      biggestToolBurst: null,
    },
    habits: {
      mostActiveHour: { value: 5, label: "21:00" },
      mostActiveWeekday: { value: 8, label: "Tue" },
      mostActiveMonth: { value: 8, label: "2026-03" },
      nightShare: 0.25,
      weekendShare: 0.004,
      channels: [],
      skimRate: null,
      correctionRate: null,
      hours: Array.from({ length: 24 }, (_, h) => ({ 9: 2, 21: 4 })[h] ?? 0),
      weekdays: [
        { name: "Mon", count: 4 },
        { name: "Tue", count: 8 },
      ],
      months: [
        { name: "2026-01", count: 0 },
        { name: "2026-02", count: 2 },
        { name: "2026-03", count: 8 },
      ],
    },
    agents: {
      messages: [
        { name: "claude", count: 300 },
        { name: "codex", count: 1 },
      ],
      costs: [],
    },
    answers: [
      { name: "the recommended one", count: 3 },
      { name: "another option", count: 0 },
      { name: "your own words", count: 1 },
    ],
    pal: {
      skillsUsed: [
        { name: "think", count: 4 },
        { name: "mine", count: 2 },
        { name: "plugin:x", count: 1 },
      ],
      skillsNeverUsed: never(["council", "idle"], 4),
      skillGroups: [
        {
          origin: "pal",
          used: [{ name: "think", count: 4 }],
          neverUsed: never(["council"], 2),
        },
        {
          origin: "personal",
          used: [{ name: "mine", count: 2 }],
          neverUsed: never(["idle"], 2),
        },
        { origin: "other", used: [{ name: "plugin:x", count: 1 }], neverUsed: null },
      ],
      promisesOnTime: null,
      promisesKept: 0,
    },
  };
}

describe("PAL Wrapped in a terminal", () => {
  test("a title, a hero card, charts, records, agents, skills and a closing card", () => {
    expect(richWrappedLines(style, wrapped())).toEqual([
      "",
      "  PAL Wrapped 2026",
      "  ━━━━━━━━━━━━━━━━",
      "  Your year with your agents · 12,345 sessions across 3 projects",
      "",
      "  ╭────────────────────────────────────────────────────╮",
      "  │                                                    │",
      "  │  12.3k       42          2.5B        $1,235        │",
      "  │  sessions    commits     tokens      API value     │",
      "  │                                                    │",
      "  ╰────────────────────────────────────────────────────╯",
      "",
      "  ✦ Your year, month by month  active hours",
      "",
      "            ███",
      "            ███",
      "            ███",
      "            ███",
      "        ▄▄▄ ███",
      "        ███ ███",
      "    Jan Feb Mar",
      "",
      "    Mar was your busiest month: 8 active hours",
      "",
      "  ✦ When you work  active days per hour, active hours per weekday",
      "",
      "                      ▅▅                      ██    ",
      "    00          06          12          18        23",
      "",
      "    Mon  ████████████              4h",
      "    Tue  ████████████████████████  8h",
      "",
      "    peak at 21:00 · Tue is your day · 25% after 22:00 · <1% on weekends",
      "",
      "  ✦ Records",
      "",
      "    12 days           longest streak                      2026-03-01 → 2026-03-12",
      "    9                 most commits in a day               2026-03-02",
      "",
      "  ✦ Your agents  messages you sent",
      "",
      "    Claude Code  ████████████████████████  100%  300",
      "    Codex        ▏                          <1%  1",
      "",
      "  ✦ Your answers  to questions where the agent recommended an option",
      "",
      "    the recommended one  ████████████████████████   75%  3",
      "    another option                                   0%  0",
      "    your own words       ████████                   25%  1",
      "",
      "  ✦ Your machines  sessions and API-equivalent cost",
      "",
      "    desk    ████████████████████████   9,000  $900.00",
      "    laptop  ████████▉                  3,345  $334.50",
      "",
      "  ✦ Your top skills",
      "",
      "    think     PAL      ████████████████  4",
      "    mine      personal ████████          2",
      "    plugin:x  other    ████              1",
      "",
      "    PAL      1 of 2 used     4 loads",
      "    personal 1 of 2 used     2 loads",
      "    other    1 used          1 load",
      "    other: plugins, the agent's own skills and ones no longer installed",
      "",
      "  ✦ Never touched  since 2026-01-05",
      "",
      "    PAL      council",
      "    personal idle",
      "",
      "  ╭────────────────────────────────────────────────────╮",
      "  │                                                    │",
      "  │  Your year in one line                             │",
      "  │  The Evening Builder                               │",
      "  │                                                    │",
      "  │  ✦ 12-day streak                                   │",
      "  │  ✦ most alive at 21:00                             │",
      "  │  ✦ think on repeat                                 │",
      "  │                                                    │",
      "  ╰────────────────────────────────────────────────────╯",
      "",
      "  See you in 2027.",
      "",
    ]);
  });

  test("a quiet year leaves out every section it has nothing for", () => {
    const quiet = wrapped();
    quiet.records.longestStreak = null;
    quiet.records.commitsInADay = null;
    quiet.habits = {
      ...quiet.habits,
      mostActiveHour: null,
      mostActiveWeekday: null,
      mostActiveMonth: null,
      hours: Array.from({ length: 24 }, () => 0),
      months: [],
    };
    quiet.agents.messages = [];
    quiet.answers = [];
    quiet.machines = quiet.machines.slice(0, 1);
    quiet.pal = { ...quiet.pal, skillsUsed: [], skillGroups: [] };
    const text = richWrappedLines(style, quiet).join("\n");

    for (const section of [
      "month by month",
      "When you work",
      "Records",
      "Your agents",
      "Your answers",
      "Your machines",
      "top skills",
    ])
      expect(text).not.toContain(section);
    expect(text).toContain(
      "│  The Builder                                       │\n  │                                                    │\n  ╰"
    );
    expect(text).not.toContain("streak");
  });

  test("the closing card names the time of day the user works most", () => {
    const at = (hour: string) => {
      const w = wrapped();
      w.habits.mostActiveHour = { value: 1, label: hour };

      return richWrappedLines(style, w).join("\n");
    };

    expect(at("05:00")).toContain("The Early Riser");
    expect(at("10:00")).toContain("The Early Riser");
    expect(at("11:00")).toContain("The Daytime Builder");
    expect(at("16:00")).toContain("The Daytime Builder");
    expect(at("17:00")).toContain("The Evening Builder");
    expect(at("22:00")).toContain("The Evening Builder");
    expect(at("23:00")).toContain("The Night Owl");
    expect(at("04:00")).toContain("The Night Owl");
  });

  test("an origin without an installed count says only how many were used", () => {
    const w = wrapped();
    w.pal.skillsNeverUsed = null;

    expect(richWrappedLines(style, w)).toContain("  ✦ Never touched");
  });

  test("ASCII terminals get a plain rule", () => {
    expect(richWrappedLines(ascii, wrapped())[2]).toBe("  ================");
  });
});

describe("compact numbers", () => {
  test("stay whole below ten thousand, then shrink to k, M and B with one decimal", () => {
    expect(
      [9_999, 10_000, 12_345, 1_000_000, 2_340_000, 1e9, 26_543_891_111].map(compact)
    ).toEqual(["9,999", "10k", "12.3k", "1M", "2.3M", "1B", "26.5B"]);
  });
});

describe("charts", () => {
  test("a bar is drawn in eighths, at least a sliver for any value, ASCII in whole cells", () => {
    expect([
      hbar(style, 3, 8, 4),
      hbar(ascii, 3, 8, 4),
      hbar(style, 0, 8, 4),
      hbar(style, 1, 1000, 4),
      hbar(ascii, 1, 1000, 4),
      hbar(style, 5, 0, 3),
    ]).toEqual(["█▌  ", "##  ", "    ", "▏   ", "#   ", "▏  "]);
  });

  test("columns grow from the bottom in eighths; ASCII fills whole cells", () => {
    expect(columns(style, [1, 4, 0], 2, 1)).toEqual(["  █  ", "▄ █  "]);
    expect(columns(ascii, [1, 4], 2, 1)).toEqual(["  #", "# #"]);
  });

  test("a sparkline leaves zero blank and scales the rest to the largest", () => {
    expect(sparkline(style, [0, 1, 4, 8])).toBe(" ▂▅█");
    expect(sparkline(ascii, [0, 1, 4, 8], 2)).toBe("  ::++@@");
    expect(sparkline(style, [0, 0])).toBe("  ");
  });
});

describe("pal cli wrapped", () => {
  test("a terminal gets the rich view, anything else the plain lines", () => {
    appendEvent("commit", {}, { ts: "2026-03-02T10:00:00.000Z", project: "p" });

    expect(wrappedLines(style, 2026)[1]).toBe("  PAL Wrapped 2026");
    expect(wrappedLines(plain, 2026)[0]).toBe("\n  PAL Wrapped 2026");
    expect(wrappedLines(plain, 2026)).toContain("\n  Totals\n");
  });

  test("the year's answers to the agent's questions come from bronze, and no other year's", () => {
    appendEvent("commit", {}, { ts: "2026-03-02T10:00:00.000Z", project: "p" });
    const askOn = (ts: string) =>
      appendEvent(
        "tool_call",
        { tool: "AskUserQuestion" },
        {
          ts,
          content: {
            tool: "AskUserQuestion",
            input: {
              questions: [
                { question: "Ship?", options: [{ label: "Yes (Recommended)" }] },
              ],
              answers: { "Ship?": "Yes (Recommended)" },
            },
          },
        }
      );
    askOn("2026-03-02T11:00:00.000Z");
    askOn("2025-06-02T11:00:00.000Z");

    expect(wrappedLines(plain, 2026)).toContain(
      "    the recommended one  100%  (1 of 1)"
    );
  });

  test("a year with nothing logged says so", () => {
    expect(wrappedLines(style, 2019)).toEqual([
      "\n  PAL Wrapped 2019",
      "\n  No events logged in 2019\n",
    ]);
  });
});
