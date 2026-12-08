import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { directoryStore } from "../src/sync/blob-store";
import { readTeamConfig, saveTeamConfig } from "../src/team/config";
import { appendEntry, createTeam, memberRecord, readLog } from "../src/team/log";
import {
  appendLines,
  appendTeamEvent,
  logFile,
  readLines,
  recordedEntries,
  recordLog,
  streamFile,
  streamId,
  streamLengths,
  teamEvents,
} from "../src/team/team-bronze";
import { testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

const TEAM = "f".repeat(32);
let dir: string;
let home: string;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  home = resolve(dir, "home");
  process.env.PAL_HOME = home;
  reload();
});

/** Writes a stream file by hand, as another member's synced stream would land. */
function stream(member: string, name: string, events: object[]) {
  const file = streamFile(home, TEAM, member, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${events.map((e) => JSON.stringify(e)).join("\n")}\n`);
}

const ev = (id: string, ts: string, type = "note") => ({
  id,
  ts: `2026-12-0${ts}T00:00:00.000Z`,
  type,
  member: "m",
  fields: {},
});

describe("team events on this machine", () => {
  test("an event with a credential is refused whole and the refusal is audited", () => {
    const where = { team: TEAM, member: "a".repeat(32) };
    const key = `${"npm_"}${"a".repeat(36)}`;

    expect(() => appendTeamEvent(home, where, "note", {}, { text: key })).toThrow(
      "Not shared with the team: it holds a npm token"
    );
    expect(
      eventsSince("team_blocked", new Date(0)).map((e) => [e.team, e.eventType, e.kinds])
    ).toEqual([[TEAM, "note", ["npm token"]]]);
    expect(readLines(streamFile(home, TEAM, where.member, streamId(home, TEAM)))).toEqual(
      []
    );

    const kept = appendTeamEvent(home, where, "note", { a: 1 });
    expect(kept).not.toHaveProperty("content");
    expect(teamEvents(home, TEAM)).toEqual([{ ...kept, line: 0 }]);
  });

  test("events come from every stream, by type, oldest first, skipping lines that do not parse", () => {
    stream("bob", "s2", [ev("b1", "3"), ev("b2", "1", "skill_published")]);
    stream("amy", "s1", [ev("a1", "2")]);
    writeFileSync(streamFile(home, TEAM, "amy", "s1"), "not json\n", { flag: "a" });
    writeFileSync(
      resolve(dirname(streamFile(home, TEAM, "amy", "s1")), "notes.txt"),
      "x\n"
    );

    expect(teamEvents(home, TEAM).map((e) => [e.id, e.line])).toEqual([
      ["b2", 1],
      ["a1", 0],
      ["b1", 0],
    ]);
    expect(teamEvents(home, TEAM, ["note"]).map((e) => e.id)).toEqual(["a1", "b1"]);
    expect(streamLengths(home, TEAM, "amy")).toEqual({ s1: 2 });
    expect(streamLengths(home, TEAM, "bob")).toEqual({ s2: 2 });
    expect(teamEvents(home, "0".repeat(32))).toEqual([]);
  });

  test("appendLines writes nothing for no lines", () => {
    const file = resolve(dir, "x", "y.jsonl");
    appendLines(file, []);
    expect(readLines(file)).toEqual([]);
    appendLines(file, ["a", "b"]);
    expect(readLines(file)).toEqual(["a", "b"]);
  });
});

describe("the log in team bronze", () => {
  test("keeps each entry once, as signed, and refuses a log that differs", async () => {
    const [owner, nora] = testIdentities(2);
    const store = directoryStore(resolve(dir, "store"));
    let log = await readLog(store, await createTeam(store, "ac", owner));
    recordLog(home, log);
    log = await appendEntry(store, log, owner, {
      kind: "add",
      member: memberRecord(nora),
      role: "reader",
    });
    recordLog(home, log);
    recordLog(home, log);

    expect(recordedEntries(home, log.team)).toEqual(log.raw);
    expect(readLines(logFile(home, log.team)).map((l) => JSON.parse(l))).toEqual([
      {
        id: "log-0",
        ts: log.entries[0].ts,
        type: "team_log_entry",
        n: 0,
        raw: log.raw[0],
      },
      {
        id: "log-1",
        ts: log.entries[1].ts,
        type: "team_log_entry",
        n: 1,
        raw: log.raw[1],
      },
    ]);

    const other = directoryStore(resolve(dir, "other"));
    const otherLog = await readLog(other, await createTeam(other, "ac", owner));
    expect(() => recordLog(home, { ...otherLog, team: log.team })).toThrow(
      "team log fork: team bronze holds a different log than the team store"
    );

    writeFileSync(logFile(home, log.team), "garbage\n", { flag: "a" });
    expect(() => recordedEntries(home, log.team)).toThrow(
      "team log tampered: team bronze holds a line that is no log entry"
    );
  });
});

describe("the team config", () => {
  test("is absent until saved, read back as saved, and unreadable reads as absent", () => {
    const config = {
      team: TEAM,
      store: { kind: "dir" as const, path: "/x" },
      head: { n: 1, hash: "h" },
    };

    expect(readTeamConfig(home)).toBeNull();
    saveTeamConfig(home, config);
    expect(readTeamConfig(home)).toEqual(config);
    expect(readTeamConfig(resolve(dir, "elsewhere"))).toBeNull();
    writeFileSync(resolve(home, "state", "team", "team.json"), "{");
    expect(readTeamConfig(home)).toBeNull();
  });
});
