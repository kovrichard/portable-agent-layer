import { beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { reload } from "../src/core/settings";
import { forgetSilver } from "../src/silver/silver";
import { skillUsesSince } from "../src/silver/skill-uses";
import { skillsPage } from "../src/tools/control-room/skills";
import { freshTestDir } from "./lib/test-home";

let HOME: string;
const NOW = new Date("2026-11-30T12:00:00.000Z");

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = HOME;
  reload();
});

/** Events as sync delivers them, so each names the machine that logged it. */
function logged(...events: Record<string, unknown>[]): void {
  const dir = storeLocation("events");
  mkdirSync(dir, { recursive: true });

  for (const e of events)
    appendFileSync(
      resolve(dir, `${String(e.ts).slice(0, 7)}.jsonl`),
      `${JSON.stringify({ machine: "desk-id", session: "s1", ...e })}\n`
    );
}

let ids = 0;
const loaded = (skill: string, ts: string, over: Record<string, unknown> = {}) => ({
  id: `e${ids++}`,
  ts,
  type: "tool_call",
  tool: "Skill",
  skill,
  ...over,
});
const typed = (command: string, ts: string, over: Record<string, unknown> = {}) => ({
  id: `e${ids++}`,
  ts,
  type: "turn",
  words: 1,
  command,
  ...over,
});

function installed(skills: Record<string, string>): void {
  mkdirSync(resolve(HOME, "cache"), { recursive: true });
  const index = Object.fromEntries(
    Object.entries(skills).map(([name, description]) => [name, { name, description }])
  );
  writeFileSync(
    resolve(HOME, "cache", "skill-index.json"),
    JSON.stringify({ skills: index })
  );

  for (const name of Object.keys(skills)) {
    mkdirSync(resolve(HOME, "skills", name), { recursive: true });
    writeFileSync(resolve(HOME, "skills", name, "SKILL.md"), `# ${name}\n`);
  }
}

describe("the skill-uses silver table", () => {
  test("keeps each skill loaded and each slash command typed, once per event, across reads", () => {
    logged(loaded("projects", "2026-11-02T10:00:00.000Z", { id: "same" }));
    skillUsesSince(null);
    logged(
      loaded("projects", "2026-11-02T10:00:00.000Z", { id: "same" }),
      typed("timebox", "2026-11-03T10:00:00.000Z"),
      { id: "plain", ts: "2026-11-03T11:00:00.000Z", type: "tool_call", tool: "Bash" },
      { id: "talk", ts: "2026-11-03T12:00:00.000Z", type: "turn", words: 4 }
    );

    const uses = skillUsesSince(null);
    forgetSilver("skill-uses");
    expect(skillUsesSince(null)).toEqual(uses);
    expect(uses.map((u) => [u.skill, u.via, u.machine, u.session])).toEqual([
      ["projects", "tool", "desk-id", "s1"],
      ["timebox", "slash", "desk-id", "s1"],
    ]);
  });

  test("reads only from the moment asked for", () => {
    logged(
      loaded("projects", "2026-11-02T10:00:00.000Z"),
      loaded("projects", "2026-11-20T10:00:00.000Z")
    );

    expect(skillUsesSince(new Date("2026-11-10T00:00:00.000Z")).map((u) => u.ts)).toEqual(
      ["2026-11-20T10:00:00.000Z"]
    );
    expect(skillUsesSince(new Date("2026-11-20T10:00:00.000Z"))).toHaveLength(1);
  });

  test("a skill or command that is not a name is no use", () => {
    logged(
      loaded("", "2026-11-02T10:00:00.000Z"),
      loaded(7 as unknown as string, "2026-11-02T11:00:00.000Z"),
      typed(true as unknown as string, "2026-11-02T12:00:00.000Z")
    );

    expect(skillUsesSince(null)).toEqual([]);
  });
});

describe("the Skills page", () => {
  test("counts each skill's uses by route, sessions and last use, most used first", () => {
    installed({ projects: "Project context.", mine: "My own skill." });
    logged(
      loaded("projects", "2026-11-20T10:00:00.000Z"),
      typed("projects", "2026-11-02T10:00:00.000Z", { session: "s2" }),
      loaded("projects", "2026-11-03T10:00:00.000Z"),
      loaded("plugin:x", "2026-11-04T10:00:00.000Z")
    );

    const page = skillsPage("all", null, NOW);
    expect(page.since).toBe("2026-11-02T10:00:00.000Z");
    expect(page.rows).toEqual([
      {
        name: "projects",
        origin: "pal",
        installed: true,
        uses: 3,
        byTool: 2,
        bySlash: 1,
        sessions: 2,
        lastUsed: "2026-11-20T10:00:00.000Z",
        listingChars: "Project context.".length,
        bodyChars: "# projects\n".length,
        hints: { hints: 0, used: 0, misfired: 0, precision: null, triggers: [] },
      },
      expect.objectContaining({ name: "plugin:x", origin: "other", installed: false }),
      expect.objectContaining({
        name: "mine",
        origin: "personal",
        uses: 0,
        lastUsed: null,
      }),
    ]);
  });

  test("a slash command counts only when it names a skill", () => {
    installed({ timebox: "Time-boxed work." });
    logged(
      typed("clear", "2026-11-02T10:00:00.000Z"),
      typed("timebox", "2026-11-02T11:00:00.000Z"),
      typed("plugin:x", "2026-11-02T12:00:00.000Z"),
      loaded("plugin:x", "2026-11-02T13:00:00.000Z")
    );

    expect(skillsPage("all", null, NOW).rows.map((r) => [r.name, r.uses])).toEqual([
      ["plugin:x", 2],
      ["timebox", 1],
    ]);
  });

  test("an old use of the retired dark factory's skill stays PAL's; another plugin's is not", () => {
    logged(
      loaded("dark-factory:po", "2026-11-02T10:00:00.000Z"),
      loaded("plugin:x", "2026-11-02T11:00:00.000Z")
    );

    expect(skillsPage("all", null, NOW).rows.map((r) => [r.name, r.origin])).toEqual([
      ["plugin:x", "other"],
      ["dark-factory:po", "pal"],
    ]);
  });

  test("a window leaves out older uses", () => {
    logged(
      loaded("projects", "2026-08-01T10:00:00.000Z"),
      loaded("projects", "2026-11-20T10:00:00.000Z")
    );

    expect(skillsPage("30", null, NOW).rows[0]?.uses).toBe(1);
    expect(skillsPage("all", null, NOW).rows[0]?.uses).toBe(2);
  });

  test("one machine's view counts only its uses, and names every machine to pick", () => {
    logged(
      loaded("projects", "2026-11-20T10:00:00.000Z"),
      loaded("projects", "2026-11-21T10:00:00.000Z", { machine: "laptop-id" }),
      {
        id: "named",
        ts: "2026-11-01T00:00:00.000Z",
        type: "machine_named",
        machineId: "laptop-id",
        label: "laptop",
      }
    );

    const page = skillsPage("all", "laptop-id", NOW);
    expect(page.rows[0]?.uses).toBe(1);
    expect(page.machines.map((m) => m.name)).toEqual(["desk", "laptop"]);
  });

  test("machines are named in order, and a use with no machine names none", () => {
    logged(
      loaded("projects", "2026-11-20T10:00:00.000Z", { machine: "zed-id" }),
      loaded("projects", "2026-11-20T11:00:00.000Z", { machine: "" }),
      loaded("projects", "2026-11-20T12:00:00.000Z", { machine: "abe-id" }),
      loaded("projects", "2026-11-20T13:00:00.000Z", { machine: "abe-id" })
    );

    expect(skillsPage("all", null, NOW).machines.map((m) => m.id)).toEqual([
      "abe-id",
      "zed-id",
    ]);
    expect(skillsPage("all", "abe-id", NOW).rows[0]?.uses).toBe(2);
    expect(skillsPage("all", "zed-id", NOW).rows[0]?.uses).toBe(1);
  });

  test("a use outside any session counts as a use but not a session", () => {
    logged(
      loaded("projects", "2026-11-20T10:00:00.000Z", { session: null }),
      loaded("projects", "2026-11-20T11:00:00.000Z")
    );

    expect(skillsPage("all", null, NOW).rows[0]).toEqual(
      expect.objectContaining({ uses: 2, sessions: 1 })
    );
  });

  test("skills never used close the list by name", () => {
    installed({ zeta: "Z.", alpha: "A.", mid: "M." });
    logged(loaded("mid", "2026-11-20T10:00:00.000Z"));

    expect(skillsPage("all", null, NOW).rows.map((r) => r.name)).toEqual([
      "mid",
      "alpha",
      "zeta",
    ]);
  });

  test("a SKILL.md's size is counted in characters, not bytes", () => {
    installed({ cafe: "Coffee." });
    writeFileSync(resolve(HOME, "skills", "cafe", "SKILL.md"), "é€\n");

    expect(skillsPage("all", null, NOW).rows[0]?.bodyChars).toBe(3);
  });

  test("skills used as often rank by their last use, latest first", () => {
    logged(
      loaded("early", "2026-11-02T10:00:00.000Z"),
      loaded("late", "2026-11-20T10:00:00.000Z"),
      loaded("middle", "2026-11-10T10:00:00.000Z")
    );

    expect(skillsPage("all", null, NOW).rows.map((r) => r.name)).toEqual([
      "late",
      "middle",
      "early",
    ]);
  });
});
