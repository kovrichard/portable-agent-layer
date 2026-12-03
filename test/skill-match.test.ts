import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { matchSkills, type SkillIndex } from "../src/context/skill-match";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const TEST_HOME = testHome(import.meta.file);

const INDEX: SkillIndex = {
  skills: {
    presentation: {
      name: "presentation",
      description: "Build branded HTML presentations from markdown using Reveal.js.",
      triggers: ["slide deck", "slides", "pitch deck"],
    },
    review: {
      name: "review",
      description: "Security-focused code review with severity ratings.",
      triggers: ["security review", "owasp"],
    },
    bare: { name: "bare", description: "No triggers at all.", triggers: [] },
  },
};

function writeIndex(index: SkillIndex) {
  mkdirSync(resolve(TEST_HOME, "cache"), { recursive: true });
  writeFileSync(resolve(TEST_HOME, "cache", "skill-index.json"), JSON.stringify(index));
}

async function setSettings(data: Record<string, unknown>) {
  writeFileSync(resolve(TEST_HOME, "memory", "pal-settings.json"), JSON.stringify(data));
  (await import("../src/core/settings")).reload();
}

async function loadMatcher() {
  const mod = await import("../src/context/skill-match");

  return mod.getSkillReminder as (prompt: string) => string | null;
}

beforeAll(() => {
  process.env.PAL_HOME = TEST_HOME;
  removeOnceReleased(TEST_HOME);
  mkdirSync(resolve(TEST_HOME, "memory"), { recursive: true });
});

beforeEach(async () => {
  const settingsPath = resolve(TEST_HOME, "memory", "pal-settings.json");
  removeOnceReleased(settingsPath);
  (await import("../src/core/settings")).reload();
  writeIndex(INDEX);
});

describe("matchSkills", () => {
  test("matches a multi-word trigger phrase in the prompt", () => {
    const matches = matchSkills("can you put together a slide deck for friday", INDEX);

    expect(matches.map((m) => m.name)).toEqual(["presentation"]);
    expect(matches[0].matched).toContain("slide deck");
  });

  test("matches a single-word trigger on a whole word only", () => {
    expect(matchSkills("rewrite these slides", INDEX)).toHaveLength(1);
    expect(matchSkills("check the slidesheet layout", INDEX)).toHaveLength(0);
  });

  test("ignores punctuation and casing on both sides", () => {
    expect(matchSkills("Do an OWASP-style pass, please.", INDEX)[0].name).toBe("review");
  });

  test("a kebab-case name trigger matches the name written with hyphens or spaces", () => {
    const index: SkillIndex = {
      skills: {
        "lead-profile": {
          name: "lead-profile",
          description: "",
          triggers: ["lead-profile"],
        },
      },
    };

    expect(matchSkills("run lead-profile on acme", index)).toHaveLength(1);
    expect(matchSkills("build a lead profile for acme", index)).toHaveLength(1);
    expect(matchSkills("a profile of the lead singer", index)).toHaveLength(0);
  });

  test("ranks a phrase hit above a single-word hit", () => {
    const index: SkillIndex = {
      skills: {
        alpha: { name: "alpha", description: "", triggers: ["deck"] },
        zeta: { name: "zeta", description: "", triggers: ["slide deck"] },
      },
    };

    expect(matchSkills("build a slide deck", index).map((m) => m.name)).toEqual([
      "zeta",
      "alpha",
    ]);
  });

  test("returns at most three skills", () => {
    const skills: SkillIndex["skills"] = {};

    for (const n of ["a", "b", "c", "d"]) {
      skills[n] = { name: n, description: "", triggers: ["slides"] };
    }

    expect(matchSkills("about slides", { skills })).toHaveLength(3);
  });

  test("returns nothing for a prompt that hits no trigger", () => {
    expect(matchSkills("rename the database column", INDEX)).toEqual([]);
  });

  test("returns nothing for an empty prompt", () => {
    expect(matchSkills("   ", INDEX)).toEqual([]);
  });

  test("skips a skill whose trigger list is empty", () => {
    expect(matchSkills("bare", INDEX)).toEqual([]);
  });
});

describe("getSkillReminder", () => {
  test("names the matched skill and the trigger that matched it", async () => {
    const reminder = (await loadMatcher())("make me a pitch deck");

    expect(reminder).toContain("Potential matching skills");
    expect(reminder).toContain("- presentation —");
    expect(reminder).toContain('"pitch deck"');
    expect(reminder).toStartWith("<system-reminder>");
  });

  test("returns null when nothing matches", async () => {
    expect((await loadMatcher())("rename the database column")).toBeNull();
  });

  test("returns null when there is no skill index on disk", async () => {
    removeOnceReleased(resolve(TEST_HOME, "cache", "skill-index.json"));

    expect((await loadMatcher())("make me a pitch deck")).toBeNull();
  });

  test("returns null when the index is unreadable", async () => {
    writeFileSync(resolve(TEST_HOME, "cache", "skill-index.json"), "{ not json");

    expect((await loadMatcher())("make me a pitch deck")).toBeNull();
  });

  test("respects the skillMatching kill switch", async () => {
    await setSettings({ dynamicContext: { skillMatching: false } });

    expect((await loadMatcher())("make me a pitch deck")).toBeNull();
  });
});
