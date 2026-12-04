import { beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { getSkillReminder, type SkillIndex } from "../src/context/skill-match";
import { reload } from "../src/core/settings";
import { forgetSilver } from "../src/silver/silver";
import { skillHintsSince } from "../src/silver/skill-hints";
import { hintStats } from "../src/tools/control-room/skill-hint-stats";
import { skillsPage } from "../src/tools/control-room/skills";
import { freshTestDir } from "./lib/test-home";

let HOME: string;
const NOW = new Date("2026-11-30T12:00:00.000Z");

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = HOME;
  reload();
});

function indexed(index: SkillIndex): void {
  mkdirSync(resolve(HOME, "cache"), { recursive: true });
  writeFileSync(resolve(HOME, "cache", "skill-index.json"), JSON.stringify(index));
}

/** Events as sync delivers them, each naming the machine that logged it. */
function logged(...events: Record<string, unknown>[]): void {
  const dir = storeLocation("events");
  mkdirSync(dir, { recursive: true });

  for (const e of events)
    appendFileSync(
      resolve(dir, `${String(e.ts).slice(0, 7)}.jsonl`),
      `${JSON.stringify({ machine: "desk", session: "s1", ...e })}\n`
    );
}

let ids = 0;
const next = () => `e${ids++}`;
const at = (time: string) => `2026-11-30T${time}.000Z`;
const hinted = (skill: string, time: string, more: Record<string, unknown> = {}) => ({
  id: next(),
  ts: at(time),
  type: "skill_hinted",
  skill,
  triggers: [skill],
  score: 3,
  ...more,
});
const prompt = (time: string, more: Record<string, unknown> = {}) => ({
  id: next(),
  ts: at(time),
  type: "turn",
  words: 3,
  ...more,
});
const load = (skill: string, time: string, more: Record<string, unknown> = {}) => ({
  id: next(),
  ts: at(time),
  type: "tool_call",
  tool: "Skill",
  skill,
  ...more,
});

const verdicts = (now = NOW) =>
  skillHintsSince(null, now).map((h) => [h.skill, h.verdict]);

describe("logging the hints shown", () => {
  test("each skill the reminder names lands in bronze with its triggers and session", () => {
    indexed({
      skills: {
        deck: {
          name: "deck",
          description: "Slides.",
          triggers: ["slide deck", "slides"],
        },
        other: { name: "other", description: "No.", triggers: ["database"] },
      },
    });

    expect(getSkillReminder("a slide deck with slides", "s9")).toContain("- deck —");
    expect(skillHintsSince(null)).toEqual([
      expect.objectContaining({
        skill: "deck",
        session: "s9",
        triggers: ["slide deck", "slides"],
      }),
    ]);
  });

  test("a hint dropped by the size cap is not logged", () => {
    const words = Array.from({ length: 40 }, (_, i) => `trigger${i}word`);
    indexed({
      skills: {
        aaa: { name: "aaa", description: "First.", triggers: words.slice(0, 20) },
        bbb: { name: "bbb", description: "Second.", triggers: words.slice(20) },
      },
    });

    getSkillReminder(words.join(" "), "s1");
    expect(skillHintsSince(null).map((h) => h.skill)).toEqual(["aaa"]);
  });

  test("a hint whose line fills the cap exactly is still shown and logged", () => {
    const frame = Buffer.byteLength('- big — B. (matched: "")');
    const trigger = "x".repeat(700 - frame);
    indexed({ skills: { big: { name: "big", description: "B.", triggers: [trigger] } } });

    expect(getSkillReminder(trigger, "s1")).toContain("- big —");
    expect(skillHintsSince(null).map((h) => h.skill)).toEqual(["big"]);
  });

  test("nothing is logged when nothing matches", () => {
    indexed({
      skills: { deck: { name: "deck", description: "S.", triggers: ["slides"] } },
    });

    expect(getSkillReminder("rename the column", "s1")).toBeNull();
    expect(skillHintsSince(null)).toEqual([]);
  });
});

describe("a hint's verdict", () => {
  test("used when the agent loaded the skill before the next prompt", () => {
    logged(
      prompt("10:00:00"),
      hinted("deck", "10:00:01"),
      load("deck", "10:00:30"),
      prompt("10:05:00")
    );

    expect(verdicts()).toEqual([["deck", "used"]]);
  });

  test("used when the prompt that drew it ran the skill as a slash command", () => {
    logged(prompt("10:00:00", { command: "deck" }), hinted("deck", "10:00:01"));

    expect(verdicts()).toEqual([["deck", "used"]]);
  });

  test("misfired when the next prompt came first, or the load was of something else", () => {
    logged(
      prompt("10:00:00"),
      hinted("deck", "10:00:01"),
      load("other", "10:00:20"),
      load("deck", "10:00:30", { session: "s2" }),
      prompt("10:05:00"),
      load("deck", "10:06:00")
    );

    expect(verdicts()).toEqual([["deck", "misfired"]]);
  });

  test("open until the next prompt or an hour passes, then misfired", () => {
    logged(prompt("10:00:00"), hinted("deck", "10:00:01"));

    expect(verdicts(new Date(at("10:30:00")))).toEqual([["deck", "open"]]);
    expect(verdicts(new Date(at("11:00:02")))).toEqual([["deck", "misfired"]]);
  });

  test("a hint outside any session, or naming no skill, is left out", () => {
    logged(hinted("deck", "10:00:01", { session: null }), hinted("", "10:00:02"), {
      ...hinted("deck", "10:00:03"),
      skill: 7,
    });

    expect(verdicts()).toEqual([]);
  });

  test("holds a hint logged twice once, however the reads fell", () => {
    const same = hinted("deck", "10:00:01");
    logged(same);
    skillHintsSince(null, NOW);
    logged(same, prompt("10:05:00"));

    const hints = skillHintsSince(null, NOW);
    forgetSilver("skill-hints");
    expect(skillHintsSince(null, NOW)).toEqual(hints);
    expect(hints).toHaveLength(1);
  });

  test("reads only from the moment asked for", () => {
    logged(hinted("deck", "09:00:00"), hinted("deck", "11:00:00"));

    expect(skillHintsSince(new Date(at("10:00:00")), NOW).map((h) => h.ts)).toEqual([
      at("11:00:00"),
    ]);
    expect(skillHintsSince(new Date(at("11:00:00")), NOW)).toHaveLength(1);
  });
});

describe("where a hint's window starts and ends", () => {
  const SOON = new Date(at("10:06:00"));

  test("a prompt at the hint's own moment is the prompt that drew it", () => {
    logged(prompt("10:00:01", { command: "deck" }), hinted("deck", "10:00:01"));
    expect(verdicts(SOON)).toEqual([["deck", "used"]]);
  });

  test("so a load after it still falls inside the window", () => {
    logged(prompt("10:00:01"), hinted("deck", "10:00:01"), load("deck", "10:00:30"));
    expect(verdicts(SOON)).toEqual([["deck", "used"]]);
  });

  test("a load at the hint's moment or the next prompt's is outside it", () => {
    logged(
      prompt("10:00:00"),
      hinted("deck", "10:00:01"),
      load("deck", "10:00:01"),
      load("deck", "10:05:00"),
      prompt("10:05:00")
    );
    expect(verdicts(SOON)).toEqual([["deck", "misfired"]]);
  });

  test("a later prompt running the skill does not count for an earlier hint", () => {
    logged(
      prompt("10:00:00"),
      hinted("deck", "10:00:01"),
      prompt("10:05:00", { command: "deck" })
    );
    expect(verdicts(SOON)).toEqual([["deck", "misfired"]]);
  });

  test("with no next prompt, a load any time after the hint is taking it", () => {
    logged(prompt("10:00:00"), hinted("deck", "10:00:01"), load("deck", "10:40:00"));
    expect(verdicts()).toEqual([["deck", "used"]]);
  });

  test("the next prompt decides a hint before the hour is up", () => {
    logged(prompt("10:00:00"), hinted("deck", "10:00:01"), prompt("10:05:00"));
    expect(verdicts(SOON)).toEqual([["deck", "misfired"]]);
  });

  test("exactly an hour on, a hint is still open", () => {
    logged(prompt("10:00:00"), hinted("deck", "10:00:01"));
    expect(verdicts(new Date(at("11:00:01")))).toEqual([["deck", "open"]]);
  });

  test("prompts synced out of order are read in time order", () => {
    logged(
      prompt("10:10:00"),
      prompt("10:05:00"),
      prompt("10:00:00"),
      hinted("deck", "10:00:01"),
      load("deck", "10:07:00")
    );
    expect(verdicts(SOON)).toEqual([["deck", "misfired"]]);
  });

  test("another session's prompts do not close the window", () => {
    logged(
      prompt("10:00:00"),
      hinted("deck", "10:00:01"),
      prompt("10:01:00", { session: "s2" }),
      load("deck", "10:02:00")
    );
    expect(verdicts(SOON)).toEqual([["deck", "used"]]);
  });

  test("only the triggers that are text are kept", () => {
    logged(
      hinted("deck", "10:00:01", { triggers: ["slides", 4] }),
      hinted("deck", "10:00:02", { triggers: "slides" })
    );
    expect(skillHintsSince(null, NOW).map((h) => h.triggers)).toEqual([["slides"], []]);
  });
});

describe("hint precision", () => {
  const hint = (verdict: "used" | "misfired" | "open", triggers: string[]) => ({
    id: next(),
    ts: at("10:00:00"),
    machine: "desk",
    session: "s1",
    skill: "deck",
    triggers,
    verdict,
  });

  test("is the share of decided hints that were used, per skill and per trigger", () => {
    expect(
      hintStats([
        hint("used", ["slides"]),
        hint("misfired", ["slides", "deck"]),
        hint("misfired", ["deck"]),
        hint("open", ["slides"]),
      ])
    ).toEqual({
      hints: 4,
      used: 1,
      misfired: 2,
      precision: 1 / 3,
      triggers: [
        { trigger: "deck", hints: 2, used: 0, misfired: 2, precision: 0 },
        { trigger: "slides", hints: 3, used: 1, misfired: 1, precision: 1 / 2 },
      ],
    });
  });

  test("a hint two triggers matched counts as hinted and followed for each", () => {
    expect(hintStats([hint("used", ["slides", "deck"])]).triggers).toEqual([
      { trigger: "deck", hints: 1, used: 1, misfired: 0, precision: 1 },
      { trigger: "slides", hints: 1, used: 1, misfired: 0, precision: 1 },
    ]);
  });

  test("a trigger whose hints are all open has no precision yet", () => {
    expect(hintStats([hint("open", ["slides"])]).triggers).toEqual([
      { trigger: "slides", hints: 1, used: 0, misfired: 0, precision: null },
    ]);
  });

  test("ties on misfires rank the trigger hinted most, then by name", () => {
    expect(
      hintStats([
        hint("used", ["b", "c"]),
        hint("used", ["c"]),
        hint("used", ["a"]),
      ]).triggers.map((t) => t.trigger)
    ).toEqual(["c", "a", "b"]);
  });

  test("is unknown until a hint is decided", () => {
    expect(hintStats([hint("open", ["slides"])]).precision).toBeNull();
    expect(hintStats([]).precision).toBeNull();
  });
});

describe("hints on the Skills page", () => {
  test("each skill carries its hints, and one machine's view only that machine's", () => {
    logged(
      prompt("10:00:00"),
      hinted("deck", "10:00:01"),
      load("deck", "10:00:30"),
      prompt("10:05:00"),
      hinted("deck", "10:05:01"),
      prompt("10:10:00"),
      hinted("deck", "10:10:01", { machine: "laptop", session: "s2" })
    );

    const page = skillsPage("all", null, NOW);
    expect(page.hints).toEqual(
      expect.objectContaining({ hints: 3, used: 1, misfired: 2 })
    );
    expect(page.rows.find((r) => r.name === "deck")?.hints.precision).toBe(1 / 3);
    expect(page.rows.find((r) => r.name === "deck")?.hints.triggers).toEqual([
      { trigger: "deck", hints: 3, used: 1, misfired: 2, precision: 1 / 3 },
    ]);
    expect(skillsPage("all", "laptop", NOW).hints.hints).toBe(1);
  });
});
