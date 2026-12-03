import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { appendEvent, bronzeMonths, type LoggedEvent } from "../src/bronze/events";
import {
  forgetSilver,
  pruneSilver,
  readSilver,
  refreshTables,
  type SilverTable,
  type SilverWindow,
  silverDir,
  verifySilver,
} from "../src/silver/silver";
import { refreshSilver } from "../src/silver/tables";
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

describe("a silver table that merges", () => {
  let parsed: number[];

  beforeEach(() => {
    parsed = [];
  });

  const merging: SilverTable<number[], number[]> = {
    name: "merged-words",
    summary: "words per turn, extended by what was appended",
    version: 1,
    window: "all",
    types: ["turn"],
    fromMonth: (events) => {
      parsed.push(events.length);

      return events.map((e) => Number(e.words));
    },
    combine: (parts) => parts.flat(),
    merge: (earlier, later) => [...earlier, ...later],
  };

  const september = () => bronzeFile("2026-09");
  const turnOn = (day: number, words: number) =>
    turn(words, `2026-09-${String(day).padStart(2, "0")}T10:00:00.000Z`);

  test("parses only the lines appended since its last read", () => {
    turnOn(1, 1);
    turnOn(2, 2);
    expect(readSilver(merging)).toEqual([1, 2]);

    turnOn(3, 3);
    expect(readSilver(merging)).toEqual([1, 2, 3]);
    expect(parsed).toEqual([2, 1]);
  });

  test("parses only what was appended to a month longer than its fingerprint", () => {
    const padding = "x".repeat(3000);

    for (let day = 1; day <= 4; day++)
      appendEvent(
        "turn",
        { words: day },
        { ts: `2026-09-0${day}T10:00:00.000Z`, session: `${day}${padding}` }
      );
    readSilver(merging);

    turnOn(5, 5);
    expect(statSync(september()).size).toBeGreaterThan(8192);
    expect(readSilver(merging)).toEqual([1, 2, 3, 4, 5]);
    expect(parsed).toEqual([4, 1]);
  });

  test("skips a line that is not an event and reads on", () => {
    turnOn(1, 1);
    readSilver(merging);
    appendFileSync(september(), "not json\n");
    turnOn(2, 2);

    expect(readSilver(merging)).toEqual([1, 2]);
  });

  test("read piece by piece, it holds what one read of the whole month holds", () => {
    for (let day = 1; day <= 12; day++) {
      turnOn(day, day);

      if (day % 5 === 0) readSilver(merging);
    }

    const pieces = readSilver(merging);
    forgetSilver("merged-words");
    expect(pieces).toEqual(readSilver(merging));
    expect(pieces).toHaveLength(12);
  });

  test("reads the whole month again when a line it already read was rewritten", () => {
    turnOn(1, 1);
    turnOn(2, 2);
    readSilver(merging);

    const text = readFileSync(september(), "utf-8");
    writeFileSync(september(), text.replace('"words":1', '"words":7'));
    utimesSync(september(), new Date(), new Date(Date.now() + 60_000));
    expect(readSilver(merging)).toEqual([7, 2]);
    expect(parsed).toEqual([2, 2]);
  });

  test("reads the whole month again when the month shrank", () => {
    turnOn(1, 1);
    turnOn(2, 2);
    readSilver(merging);

    const [first] = readFileSync(september(), "utf-8").split("\n");
    writeFileSync(september(), `${first}\n`);
    expect(readSilver(merging)).toEqual([1]);
  });

  test("waits for a line still being written, then reads it once", () => {
    turnOn(1, 1);
    const line = JSON.stringify({
      id: "late",
      ts: "2026-09-02T10:00:00.000Z",
      type: "turn",
      words: 5,
    });
    appendFileSync(september(), line.slice(0, 20));
    expect(readSilver(merging)).toEqual([1]);

    appendFileSync(september(), `${line.slice(20)}\n`);
    expect(readSilver(merging)).toEqual([1, 5]);
    expect(readSilver(merging)).toEqual([1, 5]);
  });

  test("reads the whole month again when the table's version is raised", () => {
    turnOn(1, 1);
    readSilver(merging);
    turnOn(2, 2);

    expect(readSilver({ ...merging, version: 2 })).toEqual([1, 2]);
    expect(parsed).toEqual([1, 2]);
  });
});

describe("pruning silver", () => {
  const NOW = new Date("2026-12-15T12:00:00.000Z");
  const stored = (name: string, month: string) =>
    resolve(silverDir(), name, `${month}.json`);

  test("drops a table no longer registered, and months before a table's window", () => {
    turn(1, "2026-10-01T10:00:00.000Z");
    turn(2, "2026-11-20T10:00:00.000Z");
    turn(3, "2026-12-01T10:00:00.000Z");
    readSilver(wordsTable());
    const recent = { ...wordsTable({ days: 30 }), name: "recent" };
    readSilver({ ...wordsTable(), name: "recent" });
    readSilver({ ...wordsTable(), name: "gone" });

    pruneSilver([wordsTable(), recent], NOW);

    expect(existsSync(resolve(silverDir(), "gone"))).toBe(false);
    expect(
      ["2026-10", "2026-11", "2026-12"].map((m) => existsSync(stored("words", m)))
    ).toEqual([true, true, true]);
    expect(
      ["2026-10", "2026-11", "2026-12"].map((m) => existsSync(stored("recent", m)))
    ).toEqual([false, true, true]);
  });

  test("is a no-op before anything was built", () => {
    expect(() => pruneSilver([wordsTable()], NOW)).not.toThrow();
    expect(existsSync(silverDir())).toBe(false);
  });

  test("a refresh drops a table no longer registered", () => {
    turn(1, "2026-10-01T10:00:00.000Z");
    readSilver({ ...wordsTable(), name: "gone" });
    expect(existsSync(resolve(silverDir(), "gone"))).toBe(true);

    refreshSilver();

    expect(existsSync(resolve(silverDir(), "gone"))).toBe(false);
  });
});

describe("refreshing several silver tables", () => {
  const commits: SilverTable<string[], string[]> = {
    name: "commit-ids",
    summary: "every commit's id",
    version: 1,
    window: "all",
    types: ["commit"],
    fromMonth: (events) => events.map((e) => e.id),
    combine: (parts) => parts.flat(),
    merge: (earlier, later) => [...earlier, ...later],
  };
  const commit = (id: string, ts: string) => appendEvent("commit", {}, { id, ts });

  test("parses each line of a month once for all of them, and none no table reads", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    commit("c1", "2026-09-01T11:00:00.000Z");
    appendEvent("reply", {}, { ts: "2026-09-01T12:00:00.000Z" });
    const parse = spyOn(JSON, "parse");

    const turnIds = { ...commits, name: "turn-ids", types: ["turn"] as const };

    refreshTables([wordsTable(), commits, turnIds]);

    expect(parse).toHaveBeenCalledTimes(2);
    parse.mockRestore();
    expect(readSilver(wordsTable())).toEqual([1]);
    expect(readSilver(commits)).toEqual(["c1"]);
    expect(readSilver(turnIds)).toHaveLength(1);
  });

  test("gives each table only the lines it has not read yet", () => {
    turn(4, "2026-09-01T09:00:00.000Z");
    commit("c1", "2026-09-01T10:00:00.000Z");
    readSilver(commits);
    commit("c2", "2026-09-02T10:00:00.000Z");
    turn(5, "2026-09-02T11:00:00.000Z");
    const seen: number[] = [];
    const counting = {
      ...commits,
      fromMonth: (events: LoggedEvent[]) => {
        seen.push(events.length);

        return commits.fromMonth(events);
      },
    };

    refreshTables([wordsTable(), counting]);

    expect(seen).toEqual([1]);
    expect(readSilver(commits)).toEqual(["c1", "c2"]);
    expect(readSilver(wordsTable())).toEqual([4, 5]);
  });

  test("reads a month only for the tables whose window reaches it, its first month included", () => {
    turn(1, new Date(Date.now() - 90 * 86_400_000).toISOString());
    turn(2, new Date().toISOString());

    refreshTables([wordsTable({ days: 0 })]);

    expect(built).toEqual([new Date().toISOString().slice(0, 7)]);
  });

  test("frees a large scan's garbage before the next month, and nothing after a small one", () => {
    const pad = "x".repeat(9 * 1024 * 1024);
    turn(2, "2026-10-01T10:00:00.000Z");
    writeFileSync(
      bronzeFile("2026-09"),
      `{"v":1,"id":"big","ts":"2026-09-01T10:00:00.000Z","type":"turn","words":1,"pad":"${pad}"}\n`,
      { flag: "a" }
    );
    const extending = {
      ...wordsTable(),
      merge: (a: number[], b: number[]) => [...a, ...b],
    };
    const collect = spyOn(Bun, "gc");

    refreshTables([extending]);
    expect(collect.mock.calls).toEqual([[true]]);
    turn(3, "2026-09-02T10:00:00.000Z");
    refreshTables([extending]);
    expect(collect).toHaveBeenCalledTimes(1);
    turn(4, "2026-09-03T10:00:00.000Z");
    refreshTables([extending, { ...extending, name: "words-from-scratch" }]);
    expect(collect).toHaveBeenCalledTimes(2);
    collect.mockRestore();
    expect(readSilver(extending)).toEqual([1, 3, 4, 2]);
  });
});

describe("verifying a silver table", () => {
  const appendingFirst: SilverTable<number[], number[]> = {
    ...wordsTable(),
    name: "appending-first",
    merge: (earlier, later) => [...later, ...earlier],
  };

  test("finds every month it keeps equal to a build from bronze alone", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    turn(2, "2026-10-01T10:00:00.000Z");
    readSilver(wordsTable());
    turn(3, "2026-10-02T10:00:00.000Z");

    expect(verifySilver(wordsTable())).toEqual([
      { month: "2026-09", matches: true },
      { month: "2026-10", matches: true },
    ]);
  });

  test("catches a merge that does not equal one build of the whole month", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    readSilver(appendingFirst);
    turn(2, "2026-09-02T10:00:00.000Z");

    expect(verifySilver(appendingFirst)).toEqual([{ month: "2026-09", matches: false }]);
  });

  test("catches a changed build whose version was not raised", () => {
    turn(1, "2026-09-01T10:00:00.000Z");
    readSilver(wordsTable());
    const doubled = {
      ...wordsTable(),
      fromMonth: (events: LoggedEvent[]) => events.map((e) => 2 * Number(e.words)),
    };

    expect(verifySilver(doubled)).toEqual([{ month: "2026-09", matches: false }]);
  });
});

describe("a silver read from a moment on", () => {
  test("skips the months before it", () => {
    turn(1, "2026-08-01T10:00:00.000Z");
    turn(2, "2026-09-01T10:00:00.000Z");

    expect(readSilver(wordsTable(), undefined, new Date("2026-09-20T00:00:00Z"))).toEqual(
      [2]
    );
    expect(built).toEqual(["2026-09"]);
  });

  test("never reaches past the table's own window", () => {
    const old = new Date(Date.now() - 90 * 86_400_000).toISOString();
    turn(1, old);
    turn(2, new Date().toISOString());

    expect(readSilver(wordsTable({ days: 7 }), undefined, new Date(0))).toEqual([2]);
  });
});
