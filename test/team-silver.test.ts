import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pruneSilver, silverDir, teamSilverDir } from "../src/silver/silver";
import { appendLines, streamFile, type TeamEvent } from "../src/team/team-bronze";
import {
  readTeamSilver,
  teamSkillEventsTable,
  verifyTeamSilver,
} from "../src/team/team-silver";
import { removeOnceReleased } from "./lib/remove-once-released";
import { freshTestDir } from "./lib/test-home";

const TEAM = "a".repeat(32);
const ALEX = "1".repeat(32);
const NORA = "2".repeat(32);
let home: string;

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
});

function write(member: string, stream: string, ts: string, type: string, name: string) {
  const event: TeamEvent = {
    id: `${name}-${ts}`,
    ts,
    type,
    member,
    stream,
    fields: { name },
  };
  appendLines(streamFile(home, TEAM, member, stream), [JSON.stringify(event)]);
}

const read = () =>
  readTeamSilver(teamSkillEventsTable, home, TEAM).map(
    (e) => `${e.type}:${e.fields.name}`
  );

const storedPart = (member: string, stream: string) =>
  resolve(teamSilverDir(home, TEAM), teamSkillEventsTable.name, member, `${stream}.json`);

describe("team silver", () => {
  test("holds the skill events of every stream, oldest first, and no other type", () => {
    write(ALEX, "s1", "2026-12-07T10:00:02Z", "skill_published", "deploy");
    write(NORA, "s2", "2026-12-07T10:00:01Z", "skill_published", "review");
    write(NORA, "s2", "2026-12-07T10:00:03Z", "decision", "not-a-skill");
    write(ALEX, "s1", "2026-12-07T10:00:04Z", "skill_unpublished", "deploy");

    expect(read()).toEqual([
      "skill_published:review",
      "skill_published:deploy",
      "skill_unpublished:deploy",
    ]);
  });

  test("a read answers from the kept part while its stream is unchanged", () => {
    write(ALEX, "s1", "2026-12-07T10:00:01Z", "skill_published", "deploy");
    read();
    const file = storedPart(ALEX, "s1");
    const kept = JSON.parse(readFileSync(file, "utf-8"));
    kept.part[0].fields.name = "from-the-kept-part";
    writeFileSync(file, JSON.stringify(kept));

    expect(read()).toEqual(["skill_published:from-the-kept-part"]);
  });

  test("lines appended to a stream extend its part, which still matches a full rebuild", () => {
    write(ALEX, "s1", "2026-12-07T10:00:01Z", "skill_published", "deploy");
    read();
    write(ALEX, "s1", "2026-12-07T10:00:02Z", "skill_published", "review");

    expect(read()).toEqual(["skill_published:deploy", "skill_published:review"]);
    expect(verifyTeamSilver(teamSkillEventsTable, home, TEAM)).toEqual([
      { month: `${ALEX}/s1`, matches: true },
    ]);
  });

  test("deleting team silver loses nothing: the next read rebuilds it from the streams", () => {
    write(ALEX, "s1", "2026-12-07T10:00:01Z", "skill_published", "deploy");
    const before = read();
    removeOnceReleased(teamSilverDir(home, TEAM));

    expect(read()).toEqual(before);
  });

  test("pruning the personal tables leaves the team shelves alone", () => {
    write(ALEX, "s1", "2026-12-07T10:00:01Z", "skill_published", "deploy");
    read();
    expect(teamSilverDir(home, TEAM).startsWith(silverDir())).toBe(true);
    pruneSilver([]);

    expect(existsSync(storedPart(ALEX, "s1"))).toBe(true);
  });
});
