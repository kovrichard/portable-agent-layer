import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { teamSilverDir } from "../src/silver/silver";
import { type BlobStore, directoryStore } from "../src/sync/blob-store";
import type { Identity } from "../src/team/identity";
import {
  appendEntry,
  createTeam,
  LogError,
  memberRecord,
  readLog,
  type TeamLog,
} from "../src/team/log";
import { logFile, readLines, recordLog } from "../src/team/team-bronze";
import { teamLog } from "../src/team/team-silver";
import { usePalCrypto } from "./lib/pal-crypto";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

usePalCrypto();

let home: string;
let store: BlobStore;
let owner: Identity;
let admin: Identity;
let writer: Identity;

beforeEach(() => {
  const dir = freshTestDir(import.meta.file);
  home = resolve(dir, "home");
  store = directoryStore(resolve(dir, "team"));
  [owner, admin, writer] = testIdentities(3);
});

const add = (who: Identity, role: string) =>
  ({ kind: "add", member: memberRecord(who), role }) as const;

async function teamWithAdmin(): Promise<TeamLog> {
  const log = await readLog(store, await createTeam(store, "acmecorp", owner));

  return appendEntry(store, log, owner, add(admin, "admin"));
}

const roles = (log: TeamLog) =>
  [...log.state.members.values()].map((m) => `${m.member.slice(0, 4)}:${m.role}`);

describe("the membership log in team bronze", () => {
  test("a verified log is kept entry by entry, and team silver rebuilds the same log", async () => {
    const verified = await teamWithAdmin();
    recordLog(home, verified);

    expect(readLines(logFile(home, verified.team))).toHaveLength(2);
    const held = teamLog(home, verified.team, verified.head);
    expect(held.head).toEqual(verified.head);
    expect(roles(held)).toEqual(roles(verified));
  });

  test("an entry another admin wrote reaches this machine's bronze at its next read, once", async () => {
    const before = await teamWithAdmin();
    recordLog(home, before);
    await appendEntry(store, before, admin, add(writer, "writer"));
    const after = await readLog(store, before.team, before.head);
    recordLog(home, after);
    recordLog(home, after);

    expect(readLines(logFile(home, after.team))).toHaveLength(3);
    expect(roles(teamLog(home, after.team, after.head))).toContain(
      `${writer.member.slice(0, 4)}:writer`
    );
  });

  test("a store log that differs from the one bronze holds is refused, and nothing is added", async () => {
    const verified = await teamWithAdmin();
    recordLog(home, verified);
    const forged = { ...verified, raw: [verified.raw[0], `${verified.raw[1]} `, "x"] };

    expect(() => recordLog(home, forged)).toThrow(LogError);
    expect(readLines(logFile(home, verified.team))).toHaveLength(2);
  });

  test("deleting team silver loses nothing: the log is rebuilt from team bronze", async () => {
    const verified = await teamWithAdmin();
    recordLog(home, verified);
    const first = teamLog(home, verified.team, verified.head);
    removeOnceReleased(teamSilverDir(home, verified.team));

    expect(teamLog(home, verified.team, verified.head).head).toEqual(first.head);
  });

  test("an edited team silver copy is refused: it no longer ends at the verified head", async () => {
    const verified = await teamWithAdmin();
    recordLog(home, verified);
    teamLog(home, verified.team, verified.head);
    const kept = resolve(teamSilverDir(home, verified.team), "team_log", "log.json");
    const stored = JSON.parse(readFileSync(kept, "utf-8"));
    stored.part = stored.part.slice(0, -1);
    writeFileSync(kept, JSON.stringify(stored));

    expect(() => teamLog(home, verified.team, verified.head)).toThrow(
      "this machine's copy ends at entry 0, the team store's at 1"
    );
  });
});
