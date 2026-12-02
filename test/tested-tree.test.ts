import { describe, expect, test } from "bun:test";
import { allRequiredPassed, type CheckRun } from "../.agents/scripts/tested-tree";

const ran = (
  name: string,
  conclusion: string | null,
  completedAt = "2026-12-02T10:00:00Z"
): CheckRun => ({
  name,
  conclusion,
  completedAt,
});

describe("a tree that passed on its pull request", () => {
  const required = ["test (ubuntu-latest)", "mutation"];

  test("passed when every required check succeeded", () => {
    expect(
      allRequiredPassed(required, [
        ran("test (ubuntu-latest)", "success"),
        ran("mutation", "success"),
      ])
    ).toBe(true);
  });

  test("did not pass when a required check failed, was cancelled or never ran", () => {
    expect(
      allRequiredPassed(required, [
        ran("test (ubuntu-latest)", "success"),
        ran("mutation", "failure"),
      ])
    ).toBe(false);
    expect(
      allRequiredPassed(required, [
        ran("test (ubuntu-latest)", "success"),
        ran("mutation", "cancelled"),
      ])
    ).toBe(false);
    expect(allRequiredPassed(required, [ran("test (ubuntu-latest)", "success")])).toBe(
      false
    );
  });

  test("counts a check's latest run: a rerun that passed after a cancel passes", () => {
    const runs = [
      ran("test (ubuntu-latest)", "success"),
      ran("mutation", "cancelled", "2026-12-02T10:00:00Z"),
      ran("mutation", "success", "2026-12-02T11:00:00Z"),
    ];
    expect(allRequiredPassed(required, runs)).toBe(true);
    expect(allRequiredPassed(required, runs.toReversed())).toBe(true);
  });

  test("a pass followed by a failing rerun does not pass", () => {
    const runs = [
      ran("test (ubuntu-latest)", "success"),
      ran("mutation", "success", "2026-12-02T10:00:00Z"),
      ran("mutation", "failure", "2026-12-02T11:00:00Z"),
    ];
    expect(allRequiredPassed(required, runs)).toBe(false);
  });

  test("never passes when no check is required: that is a misread rule, not a tested tree", () => {
    expect(allRequiredPassed([], [ran("mutation", "success")])).toBe(false);
  });
});
