import { describe, expect, test } from "bun:test";
import {
  type AdvisorEntry,
  fitHistory,
  type HistoryLimits,
  shorten,
} from "../src/advisor/history";

const LIMITS: HistoryLimits = {
  budgetChars: 2_000,
  recentEntries: 2,
  recentEntryChars: 400,
  olderToolChars: 50,
  messageChars: 1_000,
};

const result = (text: string): AdvisorEntry => ({ kind: "tool_result", text });

describe("shorten", () => {
  test("keeps text within the cap unchanged", () => {
    expect(shorten("abc", 3)).toBe("abc");
  });

  test("keeps the head and the tail and says how much was cut", () => {
    const cut = shorten(`HEAD${"x".repeat(100)}TAIL`, 10);

    expect(cut.startsWith("HEAD")).toBe(true);
    expect(cut.endsWith("TAIL")).toBe(true);
    expect(cut).toContain("[… 98 chars cut …]");
  });
});

describe("fitHistory", () => {
  test("shortens older tool results but keeps the recent tail whole", () => {
    const entries = [
      result("o".repeat(300)),
      result("r".repeat(300)),
      result("t".repeat(300)),
    ];
    const fitted = fitHistory(entries, LIMITS);

    expect(fitted.trimmedEntries).toBe(1);
    expect(fitted.text).toContain("r".repeat(300));
    expect(fitted.text).toContain("t".repeat(300));
    expect(fitted.text).not.toContain("o".repeat(300));
  });

  test("over budget, drops old tool entries and marks the gap, never a user message or earlier advice", () => {
    const entries: AdvisorEntry[] = [
      { kind: "user", text: "the task" },
      result("a"),
      result("b"),
      { kind: "advice", text: "earlier advice" },
      { kind: "user", text: "U".repeat(600) },
      ...Array.from({ length: 40 }, (_, index) =>
        result(`old-${index} ${"z".repeat(40)}`)
      ),
      result("recent-1"),
      result("recent-2"),
    ];
    const fitted = fitHistory(entries, LIMITS);

    expect(fitted.sentChars).toBeLessThanOrEqual(LIMITS.budgetChars + 100);
    expect(fitted.omittedEntries).toBeGreaterThan(0);
    expect(fitted.text).toContain("U".repeat(600));
    expect(fitted.text).toContain("earlier advice");
    expect(fitted.text).toContain("the task");
    expect(fitted.text).toContain("recent-2");
    expect(fitted.text).toMatch(/\[… \d+ older entries omitted …\]/);
  });

  test("under budget, omits nothing", () => {
    const fitted = fitHistory([{ kind: "user", text: "hi" }], LIMITS);

    expect(fitted.omittedEntries).toBe(0);
    expect(fitted.text).toBe("## USER\nhi");
  });
});
