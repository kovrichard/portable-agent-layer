import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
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
import { usePalCrypto } from "./lib/pal-crypto";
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

const heldRaw = (team: string) =>
  readLines(logFile(home, team)).map((line) => JSON.parse(line).raw as string);

describe("the membership log in team bronze", () => {
  test("a verified log is kept entry by entry, exactly as signed", async () => {
    const verified = await teamWithAdmin();
    recordLog(home, verified);

    expect(heldRaw(verified.team)).toEqual(verified.raw);
  });

  test("an entry another admin wrote reaches this machine's bronze at its next read, once", async () => {
    const before = await teamWithAdmin();
    recordLog(home, before);
    await appendEntry(store, before, admin, add(writer, "writer"));
    const after = await readLog(store, before.team, before.head);
    recordLog(home, after);
    recordLog(home, after);

    expect(heldRaw(after.team)).toEqual(after.raw);
    expect(after.raw).toHaveLength(3);
  });

  test("a store log that differs from the one bronze holds is refused, and nothing is added", async () => {
    const verified = await teamWithAdmin();
    recordLog(home, verified);
    const forged = { ...verified, raw: [verified.raw[0], `${verified.raw[1]} `, "x"] };

    expect(() => recordLog(home, forged)).toThrow(LogError);
    expect(heldRaw(verified.team)).toEqual(verified.raw);
  });

  test("an edited local copy is refused at the next read of the store", async () => {
    const verified = await teamWithAdmin();
    recordLog(home, verified);
    const file = logFile(home, verified.team);
    const [first, second] = readFileSync(file, "utf-8").trim().split("\n");
    const edited = { ...JSON.parse(second), raw: `${JSON.parse(second).raw} ` };
    writeFileSync(file, `${first}\n${JSON.stringify(edited)}\n`);

    expect(() => recordLog(home, verified)).toThrow(
      "team bronze holds a different log than the team store"
    );
  });
});
