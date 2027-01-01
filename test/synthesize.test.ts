import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { synthesize, writeSynthesis } from "../src/tools/agent/synthesize";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const HOME = testHome(import.meta.file);

function iso(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
}

function writeRatings(rows: { ts: string; rating: number }[]) {
  const dir = resolve(HOME, "memory", "signals");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    resolve(dir, "ratings.jsonl"),
    `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`
  );
}

function writeSession(dateYmd: string, body: string) {
  const year = dateYmd.slice(0, 4);
  const month = dateYmd.slice(4, 6);
  const dir = resolve(HOME, "memory", "learning", "session", year, month);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, `${dateYmd}-run.md`), body);
}

function ymd(daysAgo = 0): string {
  return iso(daysAgo).slice(0, 10).replace(/-/g, "");
}

beforeEach(() => {
  removeOnceReleased(HOME);
  mkdirSync(HOME, { recursive: true });
  process.env.PAL_HOME = HOME;
});

describe("synthesize — ratings", () => {
  test("reports zeros and a stable trend with no ratings", () => {
    expect(synthesize(7).ratings).toEqual({
      count: 0,
      avg: 0,
      recentAvg: 0,
      lowCount: 0,
      trend: "stable",
    });
  });

  test("averages the ratings inside the window and rounds to one decimal", () => {
    writeRatings([
      { ts: iso(1), rating: 8 },
      { ts: iso(1), rating: 7 },
      { ts: iso(1), rating: 9 },
    ]);

    const { count, avg } = synthesize(7).ratings;

    expect(count).toBe(3);
    expect(avg).toBe(8);
  });

  test("excludes ratings older than the window", () => {
    writeRatings([
      { ts: iso(1), rating: 8 },
      { ts: iso(40), rating: 1 },
    ]);

    expect(synthesize(7).ratings.count).toBe(1);
  });

  test("counts ratings of 3 or below as low", () => {
    writeRatings([
      { ts: iso(1), rating: 3 },
      { ts: iso(1), rating: 4 },
      { ts: iso(1), rating: 1 },
    ]);

    expect(synthesize(7).ratings.lowCount).toBe(2);
  });

  test("stays stable when there are too few ratings to compare halves", () => {
    writeRatings([
      { ts: iso(1), rating: 1 },
      { ts: iso(1), rating: 10 },
    ]);

    expect(synthesize(7).ratings.trend).toBe("stable");
  });

  test("reports improving when the later half scores higher", () => {
    writeRatings([
      ...Array.from({ length: 4 }, () => ({ ts: iso(2), rating: 4 })),
      ...Array.from({ length: 4 }, () => ({ ts: iso(1), rating: 9 })),
    ]);

    expect(synthesize(7).ratings.trend).toBe("improving");
  });

  test("reports declining when the later half scores lower", () => {
    writeRatings([
      ...Array.from({ length: 4 }, () => ({ ts: iso(2), rating: 9 })),
      ...Array.from({ length: 4 }, () => ({ ts: iso(1), rating: 4 })),
    ]);

    expect(synthesize(7).ratings.trend).toBe("declining");
  });

  test("reports stable when the halves are close", () => {
    writeRatings(Array.from({ length: 8 }, () => ({ ts: iso(1), rating: 7 })));

    expect(synthesize(7).ratings.trend).toBe("stable");
  });

  test("averages only the last ten ratings for the recent figure", () => {
    writeRatings([
      ...Array.from({ length: 10 }, () => ({ ts: iso(2), rating: 2 })),
      ...Array.from({ length: 10 }, () => ({ ts: iso(1), rating: 8 })),
    ]);

    expect(synthesize(7).ratings.recentAvg).toBe(8);
  });
});

describe("synthesize — session learnings", () => {
  test("no longer reads the retired session-learning files", () => {
    writeSession(ymd(1), "title: Recent");

    expect(Object.keys(synthesize(7)).sort()).toEqual(["days", "ratings", "timestamp"]);
  });
});

describe("synthesize — envelope", () => {
  test("records the requested window and a timestamp", () => {
    const state = synthesize(14);

    expect(state.days).toBe(14);
    expect(state.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe("writeSynthesis", () => {
  test("writes the state to synthesis.json and returns its path", () => {
    const state = synthesize(7);

    const path = writeSynthesis(state);

    expect(path.endsWith("synthesis.json")).toBe(true);
    expect(JSON.parse(readFileSync(path, "utf-8")).days).toBe(7);
  });

  test("writes no signal cache for the statusline", () => {
    const cache = resolve(HOME, "memory", "state", "signal-cache.json");
    writeRatings([{ ts: iso(0), rating: 8 }]);

    writeSynthesis(synthesize(7));

    expect(existsSync(cache)).toBe(false);
  });
});
