import { describe, expect, test } from "bun:test";
import {
  missedTargets,
  missedText,
  scoreProblem,
  targetProblem,
  targetsPastFloor,
} from "../src/safety/minimum-targets";
import { latestEndFor, newRun, type Run } from "../src/safety/run-mode";

const START = new Date("2026-10-31T16:00:00Z");
const FLOOR = new Date("2026-10-31T16:30:00Z");
const LATEST_END = new Date("2026-10-31T17:00:00Z");
const PAST_FLOOR = new Date("2026-10-31T16:40:00Z");

function runScored(bar: string[], scores: string | null, latestEnd?: Date): Run {
  const round = { at: START.toISOString(), scores: scores ?? "", weakest: "w", did: "d" };

  return {
    ...newRun({ kind: "minimum", scope: "s", until: FLOOR, now: START, bar, latestEnd }),
    rounds: scores === null ? [] : [round],
  };
}

const missed = (bar: string, scores: string) => missedTargets(runScored([bar], scores));

describe("reading a target", () => {
  test.each([
    "clarity: 9/10, reread against the brief",
    "clarity: at least 9/10, reread",
    "clarity: 9 / 10",
    "  clarity : 9/10",
    "clarity: no jargon\n9/10, reread",
  ])("finds the name and the score out of ten in %j", (bar) => {
    expect(missed(bar, "clarity: 8/10")).toEqual([
      { name: "clarity", target: 9, score: 8 },
    ]);
  });

  test.each([
    "tests: all pass",
    "9/10 clarity",
    "clarity 9/10",
    "dates: checked on 31/10",
    "sources: 3/100 wrong",
    "sources: 3/10.5",
    "",
  ])("finds none in %j", (bar) => {
    expect(targetProblem([bar])).toEndWith(`Without one: ${bar}`);
  });

  test("names only the dimensions without one", () => {
    expect(targetProblem(["a: 9/10", "b: good", "c: 10/10", "d"])).toEndWith(
      "Without one: b: good | d"
    );
    expect(targetProblem(["a: 9/10", "c: 10/10"])).toBeNull();
  });
});

describe("comparing a round with the targets", () => {
  test("a score at or above its target is reached, one below it is missed", () => {
    expect(missed("clarity: 9/10", "clarity: 9/10")).toEqual([]);
    expect(missed("clarity: 9/10", "clarity: 10/10")).toEqual([]);
    expect(missed("clarity: 9/10", "clarity: 8.5/10")).toMatchObject([{ score: 8.5 }]);
  });

  test("a dimension is found by its whole name, whatever its case or characters", () => {
    expect(missed("code: 9/10", "source code: 9/10")).toMatchObject([{ score: null }]);
    expect(missed("Code: 9/10", "clarity: 2/10; code: 9/10")).toEqual([]);
    expect(missed("errors, edge cases: 9/10", "errors, edge cases: 9/10")).toEqual([]);
    expect(missed("speed (p95): 9/10", "a: 1/10\nspeed (p95): 9/10")).toEqual([]);
  });

  test("a dimension without a readable score is missed, never taken as reached", () => {
    const bar = ["a: 9/10", "b: 9/10", "c: 9/10"];
    expect(scoreProblem(bar, "a: 3/10, b: good")).toBe(
      'score every dimension by its name in the bar; --scores lacks "b: n/10, c: n/10"'
    );
    expect(scoreProblem(bar, "a: 3/10, b: 1/10, c: 9/10")).toBeNull();
  });

  test("only the last round counts, and a run with no round has reached nothing", () => {
    const run = runScored(["a: 9/10"], "a: 9/10");
    const first = { ...run.rounds?.[0], scores: "a: 2/10" } as never;
    expect(missedTargets({ ...run, rounds: [first, ...(run.rounds ?? [])] })).toEqual([]);
    expect(missedTargets(runScored(["a: 9/10"], null))).toEqual([
      { name: "a", target: 9, score: null },
    ]);
  });

  test("says each miss with its score and target", () => {
    const run = runScored(["a: 9/10", "b: 8/10", "c: 7/10"], "a: 6/10, c: 7/10");
    expect(missedText(missedTargets(run))).toBe(
      "a is at 6/10 (target 9/10), b has no score yet (target 8/10)"
    );
  });
});

describe("what keeps a run going past its floor", () => {
  const short = runScored(["a: 9/10"], "a: 6/10", LATEST_END);

  test("a missed target, from the floor until just before the latest end", () => {
    expect(targetsPastFloor(short, new Date(FLOOR.getTime() - 1))).toEqual([]);
    expect(targetsPastFloor(short, FLOOR)).toHaveLength(1);
    expect(targetsPastFloor(short, new Date(LATEST_END.getTime() - 1))).toHaveLength(1);
    expect(targetsPastFloor(short, LATEST_END)).toEqual([]);
  });

  test("nothing, once every target is reached", () => {
    const reached = runScored(["a: 9/10"], "a: 9/10", LATEST_END);
    expect(targetsPastFloor(reached, PAST_FLOOR)).toEqual([]);
  });

  test("nothing, in a run that was not started to pass its floor", () => {
    expect(targetsPastFloor(runScored(["a: 9/10"], "a: 6/10"), PAST_FLOOR)).toEqual([]);
  });

  test("the latest end is twice the floor", () => {
    expect(latestEndFor(START, FLOOR)).toEqual(LATEST_END);
  });
});
