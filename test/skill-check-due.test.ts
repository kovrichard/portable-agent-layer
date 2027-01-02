import { describe, expect, test } from "bun:test";
import type { LoggedEvent } from "../src/bronze/events";
import {
  askedToday,
  type CheckOutcome,
  dueReason,
  SPEAK_BAR,
  speakVerdict,
} from "../src/context/skill-check-due";

const check = (outcome: CheckOutcome, cause = "none", hash = "h1", suggested = false) =>
  ({
    ts: "2026-11-30T10:00:00.000Z",
    outcome,
    cause,
    hash,
    suggested,
  }) as unknown as LoggedEvent;

const CLEAN = check("judged");
const FAULT = check("judged", "skill", "h1", true);
const PASSED = check("not-due");

describe("when a use of a skill is checked", () => {
  test("a skill never judged is, whatever else was recorded about it", () => {
    expect(dueReason([], "h1", false)).toBe("new");
    expect(dueReason([check("failed"), check("refused")], "h1", false)).toBe("new");
  });

  test("changed files and a fault last time bring it back at once", () => {
    expect(dueReason([CLEAN], "h2", false)).toBe("changed");
    expect(dueReason([CLEAN, FAULT], "h1", false)).toBe("trouble");
  });

  test("the agent's or the user's own trouble counts as a clean check", () => {
    expect(dueReason([check("judged", "agent")], "h1", false)).toBeNull();
  });

  test("a fault with no change to make is no reason to look at every next use", () => {
    expect(dueReason([check("judged", "skill")], "h1", false)).toBeNull();
  });

  test("a load with no work after it is neither a check nor a use", () => {
    const idle = check("no-work");

    expect(dueReason([idle, idle], "h1", false)).toBe("new");
    expect(dueReason([CLEAN, idle, idle, idle], "h1", false)).toBeNull();
    expect(dueReason([CLEAN, idle, PASSED], "h1", false)).toBe("interval");
  });

  test("each clean check doubles the uses until the next one", () => {
    const usesUntilDue = (start: LoggedEvent[]) => {
      const checks = [...start];

      while (dueReason(checks, "h1", false) === null) checks.push(PASSED);

      return checks.length - start.length + 1;
    };

    expect(usesUntilDue([CLEAN])).toBe(2);
    expect(usesUntilDue([CLEAN, CLEAN])).toBe(4);
    expect(usesUntilDue([CLEAN, CLEAN, CLEAN])).toBe(8);
    expect(usesUntilDue(new Array(9).fill(CLEAN))).toBe(32);
  });

  test("a fault or a change starts the doubling over", () => {
    expect(dueReason([CLEAN, CLEAN, FAULT, CLEAN, PASSED], "h1", false)).toBe("interval");
    const changed = [check("judged", "none", "h0"), CLEAN, PASSED];
    expect(dueReason(changed, "h1", false)).toBe("interval");
  });

  test("clear evidence does not wait for its turn", () => {
    expect(dueReason([CLEAN], "h1", true)).toBe("evidence");
  });
});

describe("the daily limit", () => {
  test("counts every time a model was asked in the last day, answered or not", () => {
    const checks = [
      CLEAN,
      check("failed"),
      check("refused"),
      PASSED,
      check("over-limit"),
    ];

    expect(askedToday(checks, new Date("2026-11-30T12:00:00.000Z"))).toBe(3);
    expect(askedToday(checks, new Date("2026-12-01T12:00:00.000Z"))).toBe(0);
  });
});

describe("before it may speak", () => {
  test("enough labelled suggestions must be right often enough", () => {
    expect(SPEAK_BAR).toEqual({ labelled: 20, right: 0.9 });
    expect(speakVerdict(19, 0)).toBe("too early");
    expect(speakVerdict(18, 2)).toBe("met");
    expect(speakVerdict(17, 3)).toBe("not met");
  });
});
