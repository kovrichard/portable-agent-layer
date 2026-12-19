import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { reload, settingsPath } from "../src/core/settings";
import {
  ensureMemberName,
  MemberNameError,
  memberNames,
  nameMember,
} from "../src/team/member-names";
import { streamFile } from "../src/team/team-bronze";
import { freshTestDir } from "./lib/test-home";

const TEAM = "f".repeat(32);
const ME = "a".repeat(32);
const TEAMMATE = "b".repeat(32);
const where = { team: TEAM, member: ME };
let home: string;

beforeEach(() => {
  home = resolve(freshTestDir(import.meta.file), "home");
  process.env.PAL_HOME = home;
  reload();
});

function principalIs(name: string): void {
  mkdirSync(dirname(settingsPath()), { recursive: true });
  writeFileSync(settingsPath(), JSON.stringify({ identity: { principal: { name } } }));
  reload();
}

/** A teammate's stream as team sync leaves it on this machine. */
function teammateNamed(name: string, ts: string, stream = "s1"): void {
  const file = streamFile(home, TEAM, TEAMMATE, stream);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    `${JSON.stringify({ id: ts, ts, type: "member_named", member: TEAMMATE, stream, fields: { name } })}\n`,
    { flag: "a" }
  );
}

const asked = (answer: string) => {
  const questions: string[] = [];

  return {
    questions,
    ask: async (q: string) => {
      questions.push(q);

      return answer;
    },
  };
};

describe("memberNames", () => {
  test("each member's newest name counts", () => {
    teammateNamed("Nora", "2026-12-18T10:00:00.000Z");
    teammateNamed("Nóra", "2026-12-18T11:00:00.000Z");
    nameMember(home, where, "Alex");

    expect(memberNames(home, TEAM)).toEqual(
      new Map([
        [TEAMMATE, "Nóra"],
        [ME, "Alex"],
      ])
    );
  });

  test("across one member's machines the newest name counts, whichever stream is read first", () => {
    teammateNamed("Nóra", "2026-12-18T11:00:00.000Z", "a-laptop");
    teammateNamed("Nora", "2026-12-18T10:00:00.000Z", "z-desktop");

    expect(memberNames(home, TEAM).get(TEAMMATE)).toBe("Nóra");
  });
});

describe("nameMember", () => {
  test("keeps a name on one line, its spaces collapsed", () => {
    expect(nameMember(home, where, "  José   María ")).toBe("José María");
  });

  test.each([
    ["", "is empty"],
    ["x".repeat(61), "is longer than 60 characters"],
  ])("refuses a name that %s", (name, why) => {
    expect(() => nameMember(home, where, name)).toThrow(MemberNameError);
    expect(() => nameMember(home, where, name)).toThrow(why);
  });
});

describe("ensureMemberName", () => {
  test("asks once, offering the name PAL knows, and Enter keeps it", async () => {
    principalIs("Alex");
    const terminal = asked("");

    expect(await ensureMemberName(home, where, terminal.ask)).toBe("Alex");
    expect(await ensureMemberName(home, where, terminal.ask)).toBeNull();
    expect(terminal.questions).toEqual(["Your name for the team [Alex]: "]);
  });

  test("a typed answer wins over the name PAL knows", async () => {
    principalIs("Alex");

    expect(await ensureMemberName(home, where, asked("Alexander").ask)).toBe("Alexander");
    expect(memberNames(home, TEAM).get(ME)).toBe("Alexander");
  });

  test("the install default User is never offered, and Enter on it names nobody", async () => {
    const terminal = asked("");

    expect(await ensureMemberName(home, where, terminal.ask)).toBeNull();
    expect(terminal.questions).toEqual(["Your name for the team: "]);
    expect(memberNames(home, TEAM).has(ME)).toBe(false);
  });

  test("without a terminal, the name PAL knows is taken as it is", async () => {
    principalIs("Alex");

    expect(await ensureMemberName(home, where, null)).toBe("Alex");
  });

  test("without a terminal and with only the default, nobody is named", async () => {
    expect(await ensureMemberName(home, where, null)).toBeNull();
  });
});
