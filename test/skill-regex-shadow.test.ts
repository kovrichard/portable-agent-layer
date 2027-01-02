import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, eventsSince } from "../src/bronze/events";
import { contentFor } from "../src/bronze/evidence";
import { skillCommand } from "../src/cli/skill";
import { formatRow, withCandidates } from "../src/cli/skill-backtest";
import {
  getSkillReminder,
  matchSkills,
  type SkillIndex,
} from "../src/context/skill-match";
import {
  backtestRegexTriggers,
  passesBar,
  type RegexTriggerRow,
} from "../src/context/skill-regex-backtest";
import { reload } from "../src/core/settings";
import type { Evidence, SkillHint } from "../src/silver/skill-hints";
import { runCommand } from "../src/tools/lib/command";
import { freshTestDir } from "./lib/test-home";

let HOME: string;
const DECK_REGEX = "/\\bdeck\\b.*\\bfriday\\b/i";

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = HOME;
  reload();
});

function indexed(index: SkillIndex): void {
  mkdirSync(resolve(HOME, "cache"), { recursive: true });
  writeFileSync(resolve(HOME, "cache", "skill-index.json"), JSON.stringify(index));
}

const deckIndex = (...triggers: string[]): SkillIndex => ({
  skills: { deck: { name: "deck", description: "Slides.", triggers } },
});

const shadowed = () => eventsSince("skill_regex_shadowed", new Date(0));

describe("regex triggers in shadow", () => {
  test("a regex hit is logged with its trigger and shows no hint", () => {
    indexed(deckIndex("slides", DECK_REGEX));

    expect(getSkillReminder("Build the deck by Friday", "s1")).toBeNull();
    const [event] = shadowed();
    expect(event).toEqual(expect.objectContaining({ skill: "deck", session: "s1" }));
    expect(contentFor(event.id)?.triggers).toEqual([DECK_REGEX]);
    expect(eventsSince("skill_hinted", new Date(0))).toEqual([]);
  });

  test("a phrase hit still shows, and the regex never joins its matched triggers", () => {
    indexed(deckIndex("slides", DECK_REGEX));

    const reminder = getSkillReminder("slides: the deck for friday", "s1");
    expect(reminder).toContain('(matched: "slides")');
    expect(reminder).not.toContain("friday");
    expect(shadowed()).toHaveLength(1);
  });

  test("a regex trigger is never read as a phrase", () => {
    expect(matchSkills("the deck", deckIndex("/deck/"))).toEqual([]);
  });

  test("two regex hits of one skill land as one event", () => {
    indexed(deckIndex(DECK_REGEX, "/friday/"));

    getSkillReminder("deck on friday", "s1");
    expect(shadowed()).toHaveLength(1);
    expect(contentFor(shadowed()[0].id)?.triggers).toEqual([DECK_REGEX, "/friday/"]);
  });

  test("nothing is logged when no regex fires", () => {
    indexed(deckIndex("slides", DECK_REGEX));

    expect(getSkillReminder("rewrite these slides", "s1")).toContain("- deck —");
    expect(shadowed()).toEqual([]);
  });

  test("a malformed regex leaves the phrase triggers working", () => {
    indexed(deckIndex("/deck(/", "slides"));

    expect(getSkillReminder("deck( slides", "s1")).toContain('(matched: "slides")');
    expect(shadowed()).toEqual([]);
  });
});

const prompt = (ts: string, text: string | null, session = "s1") => ({
  ts: `2026-11-30T${ts}.000Z`,
  session,
  text,
});

function evidence(
  prompts: { ts: string; command?: string }[],
  loads: { ts: string; skill: string }[] = []
): Evidence {
  return {
    promptsBySession: new Map([
      ["s1", prompts.map((p) => ({ ts: `2026-11-30T${p.ts}.000Z`, command: p.command }))],
    ]),
    loads: loads.map((l, i) => ({
      id: `u${i}`,
      ts: `2026-11-30T${l.ts}.000Z`,
      machine: "desk",
      session: "s1",
      skill: l.skill,
      via: "tool" as const,
      hash: null,
      agentId: null,
    })),
    now: new Date("2026-11-30T12:00:00.000Z"),
  };
}

const hint = (ts: string, verdict: SkillHint["verdict"], skill = "deck"): SkillHint => ({
  id: `h${ts}`,
  ts: `2026-11-30T${ts}.000Z`,
  machine: "desk",
  session: "s1",
  skill,
  triggers: ["slides"],
  verdict,
});

describe("backtestRegexTriggers", () => {
  const prompts = [
    prompt("10:00:00", "the deck for Friday"),
    prompt("10:05:00", "deck by friday, please"),
    prompt("10:10:00", "a friday deck"),
    prompt("11:58:00", "Deck on Friday"),
    prompt("11:59:00", null),
  ];

  test("counts fires and scores each by what the agent did before the next prompt", () => {
    const [row] = backtestRegexTriggers({
      prompts,
      index: deckIndex("slides", DECK_REGEX),
      hints: [hint("10:05:01", "used"), hint("10:10:01", "misfired")],
      evidence: evidence(
        [{ ts: "10:00:00" }, { ts: "10:05:00", command: "deck" }, { ts: "10:10:00" }],
        [{ ts: "10:00:30", skill: "deck" }]
      ),
    });

    expect(row).toEqual({
      skill: "deck",
      trigger: DECK_REGEX,
      error: null,
      fires: 3,
      used: 2,
      misfired: 0,
      open: 1,
      alsoHinted: 1,
      phraseHints: 2,
      phraseHintsUsed: 1,
      passes: false,
    });
  });

  test("a trigger passes once enough of its settled hints were used", () => {
    const fridays = Array.from({ length: 5 }, (_, i) =>
      prompt(`10:0${i}:00`, "deck friday")
    );
    const used = evidence(
      fridays.map((p) => ({ ts: p.ts.slice(11, 19) })),
      fridays.map((p) => ({ ts: `${p.ts.slice(11, 17)}30`, skill: "deck" }))
    );
    const [row] = backtestRegexTriggers({
      prompts: fridays,
      index: deckIndex(DECK_REGEX),
      hints: [],
      evidence: used,
    });

    expect([row.used, row.passes]).toEqual([5, true]);
  });

  test("a hint after the next prompt does not count as already hinted", () => {
    const [row] = backtestRegexTriggers({
      prompts: [prompt("10:00:00", "deck friday")],
      index: deckIndex(DECK_REGEX),
      hints: [hint("10:06:00", "misfired")],
      evidence: evidence([{ ts: "10:00:00" }, { ts: "10:05:00" }]),
    });

    expect(row.alsoHinted).toBe(0);
    expect(row.misfired).toBe(1);
  });

  test("a hint of another skill or session does not count as already hinted", () => {
    const [row] = backtestRegexTriggers({
      prompts: [prompt("10:00:00", "deck friday")],
      index: deckIndex(DECK_REGEX),
      hints: [
        hint("10:00:01", "used", "other"),
        { ...hint("10:00:02", "used"), session: "s2" },
      ],
      evidence: evidence([{ ts: "10:00:00" }]),
    });

    expect(row.alsoHinted).toBe(0);
  });

  test("a malformed trigger reports why and counts nothing", () => {
    const [row] = backtestRegexTriggers({
      prompts,
      index: deckIndex("/(deck)+/"),
      hints: [],
      evidence: evidence([]),
    });

    expect(row.fires).toBe(0);
    expect(row.error).toContain("backtrack");
  });

  test("phrase triggers and empty indexes give no rows", () => {
    const input = { prompts, hints: [], evidence: evidence([]) };

    expect(backtestRegexTriggers({ ...input, index: deckIndex("slides") })).toEqual([]);
    expect(backtestRegexTriggers({ ...input, index: {} })).toEqual([]);
    expect(
      backtestRegexTriggers({ ...input, index: { skills: { a: { name: "a" } } } })
    ).toEqual([]);
  });
});

describe("pal cli skill backtest", () => {
  async function run(args: string[]): Promise<{ code: number; out: string[] }> {
    const out: string[] = [];
    const log = spyOn(console, "log").mockImplementation((...a) => {
      out.push(a.join(" "));
    });
    const err = spyOn(console, "error").mockImplementation(() => {});

    try {
      const code = await runCommand(skillCommand, ["backtest", ...args], ["pal"]);

      return { code, out };
    } finally {
      log.mockRestore();
      err.mockRestore();
    }
  }

  function typed(text: string, ts: string, session = "s1"): void {
    appendEvent("turn", { words: 3 }, { ts, session, content: { prompt: text } });
  }

  test("replays the prompts kept on this machine through the index and the candidates", async () => {
    indexed(deckIndex("slides", DECK_REGEX));
    typed("the deck for friday", new Date(Date.now() - 3_600_000 * 3).toISOString());
    typed("ship it to prod", new Date(Date.now() - 600_000).toISOString());

    const { code, out } = await run(["--trigger", "ship=/\\bprod\\b/"]);

    expect(code).toBe(0);
    expect(out).toEqual([
      `deck ${DECK_REGEX}: 1 would fire, 0 used, 1 misfired, 0 open, 0 already hinted by a phrase (phrase hints: 0/0 used); below the bar (5+ settled hints, 50%+ used)`,
      "ship /\\bprod\\b/: 1 would fire, 0 used, 0 misfired, 1 open, 0 already hinted by a phrase (phrase hints: 0/0 used); below the bar (5+ settled hints, 50%+ used)",
    ]);
  });

  test("--days leaves older prompts out, and --json prints the rows", async () => {
    indexed(deckIndex(DECK_REGEX));
    typed("deck friday", new Date(Date.now() - 86_400_000 * 3).toISOString());

    const { out } = await run(["--days", "2", "--json"]);
    const rows = JSON.parse(out.join("\n")) as RegexTriggerRow[];

    expect(rows.map((r) => [r.trigger, r.fires])).toEqual([[DECK_REGEX, 0]]);
  });

  test("says so when no regex trigger is indexed", async () => {
    const { code, out } = await run([]);

    expect(code).toBe(0);
    expect(out).toEqual([
      "No regex triggers in the skill index; pass one with --trigger.",
    ]);
  });

  test("refuses a candidate that is not <skill>=/pattern/ and a bad --days", async () => {
    expect((await run(["--trigger", "ship=prod"])).code).not.toBe(0);
    expect((await run(["--trigger", "=/prod/"])).code).not.toBe(0);
    expect((await run(["--trigger", "/prod/"])).code).not.toBe(0);
    expect((await run(["--days", "0"])).code).not.toBe(0);
    expect((await run(["--days", "1.5"])).code).not.toBe(0);
  });
});

describe("candidates and rows", () => {
  test("a candidate joins its skill's triggers without changing the installed index", () => {
    const installed = deckIndex("slides");
    const merged = withCandidates(installed, ["deck=/a/", "new = /b/i"]);

    expect(merged.skills.deck.triggers).toEqual(["slides", "/a/"]);
    expect(merged.skills.new).toEqual({
      name: "new",
      description: "",
      triggers: ["/b/i"],
    });
    expect(installed.skills.deck.triggers).toEqual(["slides"]);
    expect(withCandidates(null, []).skills).toEqual({});
  });

  test("a skipped trigger prints why", () => {
    const row = {
      skill: "deck",
      trigger: "/(a)+/",
      error: "too slow",
    } as RegexTriggerRow;

    expect(formatRow(row)).toBe("deck /(a)+/: skipped, too slow");
  });

  test("the bar needs five settled hints, half of them used; open ones count for nothing", () => {
    const row = (used: number, misfired: number, open = 0) =>
      ({ used, misfired, open }) as RegexTriggerRow;

    expect(passesBar(row(3, 2))).toBe(true);
    expect(passesBar(row(2, 2, 9))).toBe(false);
    expect(passesBar(row(2, 3))).toBe(false);
    expect(passesBar(row(0, 0))).toBe(false);
  });

  test("a row says whether it passes the bar", () => {
    const row = { skill: "d", trigger: "/a/", error: null } as RegexTriggerRow;

    expect(formatRow({ ...row, passes: true })).toEndWith("; passes the bar");
    expect(formatRow({ ...row, passes: false })).toEndWith(
      "; below the bar (5+ settled hints, 50%+ used)"
    );
  });
});
