import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { appendEvent, bronzeMonths, type LoggedEvent } from "../src/bronze/events";
import {
  forgetSilver,
  readSilver,
  type SilverTable,
  type SilverWindow,
  silverDir,
} from "../src/silver/silver";
import { freshTestDir } from "./lib/test-home";

let home: string;
let built: string[];

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  built = [];
});

const bronzeFile = (month: string) =>
  resolve(home, "records", "bronze", "events", `${month}.jsonl`);

function wordsTable(
  window: SilverWindow = "all",
  version = 1
): SilverTable<number[], number[]> {
  return {
    name: "words",
    summary: "words per turn",
    version,
    window,
    types: ["turn"],
    fromMonth: (events: LoggedEvent[]) => {
      built.push(events[0]?.ts.slice(0, 7) ?? "empty");

      return events.map((e) => Number(e.words));
    },
    combine: (parts) => parts.flat(),
  };
}

const turn = (words: number, ts: string) => appendEvent("turn", { words }, { ts });

describe("a silver table", () => {
  test("is built from the bronze events of its types, month by month", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    appendEvent("commit", {}, { ts: "2026-09-02T10:00:00.000Z" });
    turn(2, "2026-10-01T10:00:00.000Z");

    expect(readSilver(wordsTable())).toEqual([1, 2]);
    expect(built).toEqual(["2026-09", "2026-10"]);
  });

  test("builds only the months whose bronze changed since the last read", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    turn(2, "2026-10-01T10:00:00.000Z");
    readSilver(wordsTable());
    built = [];

    turn(3, "2026-10-02T10:00:00.000Z");
    expect(readSilver(wordsTable())).toEqual([1, 2, 3]);
    expect(built).toEqual(["2026-10"]);
  });

  test("builds a month again when its bronze was rewritten to the same size", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    readSilver(wordsTable());
    built = [];

    utimesSync(bronzeFile("2026-09"), new Date(), new Date(Date.now() + 60_000));
    readSilver(wordsTable());
    expect(built).toEqual(["2026-09"]);
  });

  test("builds a month again when its bronze grew but kept its time", () => {
    const moment = new Date("2026-09-03T00:00:00Z");
    turn(1, "2026-09-01T10:00:00.000Z");
    utimesSync(bronzeFile("2026-09"), moment, moment);
    readSilver(wordsTable());

    turn(2, "2026-09-02T10:00:00.000Z");
    utimesSync(bronzeFile("2026-09"), moment, moment);
    expect(statSync(bronzeFile("2026-09")).mtimeMs).toBe(moment.getTime());
    expect(readSilver(wordsTable())).toEqual([1, 2]);
  });

  test("builds every month again when the table's version is raised", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    readSilver(wordsTable());
    built = [];

    readSilver(wordsTable("all", 2));
    expect(built).toEqual(["2026-09"]);
  });

  test("deleted, it is built again from bronze alone and reads the same", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    turn(2, "2026-10-01T10:00:00.000Z");
    const before = readSilver(wordsTable());

    forgetSilver("words");
    expect(existsSync(resolve(silverDir(), "words"))).toBe(false);
    expect(readSilver(wordsTable())).toEqual(before);
    forgetSilver("never-built");
  });

  test("reads only the month logs in bronze, oldest first, whatever else lies beside them", () => {
    turn(2, "2026-10-01T10:00:00.000Z");
    turn(1, "2026-09-01T10:00:00.000Z");
    const line = `${JSON.stringify({ id: "x", ts: "2026-09-05T10:00:00.000Z", type: "turn", words: 9 })}\n`;
    writeFileSync(`${bronzeFile("2026-09")}.tmp`, line);
    writeFileSync(resolve(dirname(bronzeFile("2026-09")), "old-2026-08.jsonl"), line);

    expect(bronzeMonths().map((m) => m.month)).toEqual(["2026-09", "2026-10"]);
    expect(readSilver(wordsTable())).toEqual([1, 2]);
  });

  test("keeps one file per month under records/silver", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    readSilver(wordsTable());

    const stored = JSON.parse(
      readFileSync(resolve(home, "records", "silver", "words", "2026-09.json"), "utf-8")
    );
    expect(stored.part).toEqual([1]);
    expect(stored.version).toBe(1);
  });

  test("reads only the months its window reaches", () => {
    const now = new Date();
    const old = new Date(now.getTime() - 90 * 86_400_000).toISOString();
    turn(1, old);
    turn(2, now.toISOString());

    expect(readSilver(wordsTable({ days: 7 }))).toEqual([2]);
    expect(built).toEqual([now.toISOString().slice(0, 7)]);
  });

  test("reads the whole month its window starts in", () => {
    turn(1, "2026-08-01T10:00:00.000Z");
    turn(2, "2026-09-01T10:00:00.000Z");
    turn(3, "2026-10-01T10:00:00.000Z");

    expect(readSilver(wordsTable({ days: 7 }), new Date("2026-10-03T00:00:00Z"))).toEqual(
      [2, 3]
    );
  });
});

describe("a silver table as it stood at a past moment", () => {
  test("holds only what bronze held by then, and keeps no file for it", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    turn(2, "2026-09-20T10:00:00.000Z");
    turn(3, "2026-10-01T10:00:00.000Z");

    expect(readSilver(wordsTable(), new Date("2026-09-10T00:00:00Z"))).toEqual([1]);
    expect(existsSync(resolve(silverDir(), "words", "2026-09.json"))).toBe(false);
    expect(readSilver(wordsTable(), new Date("2026-09-30T00:00:00Z"))).toEqual([1, 2]);
    expect(readSilver(wordsTable(), new Date("2026-09-20T10:00:00.000Z"))).toEqual([
      1, 2,
    ]);
  });

  test("reuses the stored months that lie wholly before it", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    turn(2, "2026-10-05T10:00:00.000Z");
    readSilver(wordsTable());
    built = [];

    expect(readSilver(wordsTable(), new Date("2026-10-01T00:00:00Z"))).toEqual([1]);
    expect(built).toEqual(["empty"]);
  });
});
