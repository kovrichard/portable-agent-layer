import { beforeEach, describe, expect, test } from "bun:test";
import { readEvents } from "../src/progress/progress-tree";
import {
  LONGEST_LIMIT,
  SHORTEST_LIMIT,
  type Stretch,
  staleLimit,
  stretchesLeftAlone,
  workedDays,
} from "../src/progress/stale-limit";
import { on, open, projectWorkedOn, record, SCOPE } from "./lib/stale-fixture";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

const times = (count: number, days: number, returned: boolean): Stretch[] =>
  Array.from({ length: count }, () => ({ days, returned }));

const events = () => readEvents().filter((event) => event.scope === SCOPE);

/** The stretches of the items a test opened, without those of the item that only makes worked days. */
function stretchesOf(...nodes: string[]): Stretch[] {
  const days = workedDays(events());

  return stretchesLeftAlone(
    events().filter((event) => nodes.includes(event.node)),
    days
  );
}

const longOnes = (stretches: Stretch[]) => stretches.filter(({ days }) => days > 0);

describe("the limit learned from how often someone came back", () => {
  test("is 60 worked days without history", () => {
    expect(staleLimit([])).toEqual({
      days: LONGEST_LIMIT,
      leftAlone: 0,
      returned: 0,
      chance: 0.5,
    });
    expect(LONGEST_LIMIT).toBe(60);
  });

  test("is the first wait after which (returns + 1) / (stretches + 2) is below 5%", () => {
    const history = [...times(1, 9, true), ...times(38, 20, false)];

    expect(staleLimit([...history, ...times(1, 12, true)])).toEqual({
      days: 10,
      leftAlone: 39,
      returned: 1,
      chance: 2 / 41,
    });
    expect(staleLimit([...history, ...times(1, 12, true)].slice(1)).days).toBe(5);
  });

  test("needs 19 stretches nobody returned from: 18 are too few to say it is rare", () => {
    expect(staleLimit(times(18, 30, false)).days).toBe(60);
    expect(staleLimit(times(19, 30, false)).days).toBe(5);
  });

  test("is never under 5 worked days, however sure the numbers are", () => {
    expect(staleLimit(times(1000, 5, false)).days).toBe(SHORTEST_LIMIT);
    expect(SHORTEST_LIMIT).toBe(5);
  });

  test("is never over 60 worked days, however often someone comes back", () => {
    expect(staleLimit(times(50, 80, true)).days).toBe(60);
  });
});

describe("how long an item was left alone", () => {
  test("is counted in days its project was worked on, not in calendar days", () => {
    open(on(0), "x");
    projectWorkedOn([1, 20, 40]);
    record(on(60), "x", "enter", {});

    expect(longOnes(stretchesOf("x"))).toEqual([{ days: 3, returned: true }]);
  });

  test("runs on to the last worked day while nobody came back", () => {
    open(on(0), "x");
    projectWorkedOn([1, 2, 3, 4]);

    expect(stretchesOf("x")).toEqual([{ days: 4, returned: false }]);
  });

  test("does not count the work of another project", () => {
    open(on(0), "x");
    projectWorkedOn([1, 2, 3], "elsewhere");

    expect(stretchesOf("x")).toEqual([{ days: 0, returned: false }]);
  });

  test("work on something under an item is a return to it", () => {
    open(on(0), "x");
    open(on(0, 11), "child", "x");
    projectWorkedOn([1, 2, 3, 4]);
    record(on(4, 11), "child", "stopped", { text: "further" });

    expect(longOnes(stretchesOf("x", "child"))).toEqual([
      { days: 3, returned: true },
      { days: 3, returned: true },
    ]);
  });

  test("a finished item is not left alone, and one entered again is from then on", () => {
    open(on(0), "x");
    record(on(0, 11), "x", "done", {});
    projectWorkedOn([1, 2, 3, 4, 5]);
    expect(longOnes(stretchesOf("x"))).toEqual([]);

    record(on(3, 11), "x", "enter", {});
    expect(longOnes(stretchesOf("x"))).toEqual([{ days: 2, returned: false }]);
  });

  test("a return to an item closed as stale counts from when it was last worked on", () => {
    open(on(0), "x");
    projectWorkedOn([1, 2, 3, 4, 5, 6, 7, 8]);
    record(on(6, 12), "", "stale", {
      after: 5,
      items: [{ node: "x", touched: on(0).toISOString() }],
    });
    record(on(8, 12), "x", "enter", {});

    expect(longOnes(stretchesOf("x", ""))).toEqual([{ days: 7, returned: true }]);
  });
});

describe("what PAL writes by itself", () => {
  const writtenByPal = {
    "where git stood": () =>
      record(on(3), "", "git-cursor", { branch: "main", head: "abc1234" }),
    "how a PR ended": () =>
      record(on(3), "x", "pr-settled", {
        ref: "#1",
        state: "merged",
        at: on(3).toISOString(),
      }),
    "the note a session's end leaves": () =>
      record(on(3), "x", "stopped", { text: "Done: a summary", auto: true }),
    "a closing as stale": () => record(on(3), "", "stale", { after: 5, items: [] }),
    "a closing taken back": () =>
      record(on(3), "", "stale-undone", { pass: on(2).toISOString(), items: ["x"] }),
  };

  for (const [what, write] of Object.entries(writtenByPal)) {
    test(`${what} is no return and makes no worked day`, () => {
      open(on(0), "x");
      projectWorkedOn([1, 2, 5]);
      write();

      expect(stretchesOf("x", "")).toEqual([{ days: 3, returned: false }]);
      expect(workedDays(events())).toHaveLength(4);
    });
  }

  test("an item its end-of-session note opened starts to be left alone, on a day that does not count as worked", () => {
    const when = on(3);
    record(when, "x", "open", { title: "A session", parent: null });
    record(when, "x", "stopped", { text: "Done: a summary", auto: true });
    projectWorkedOn([1, 4, 5]);

    expect(stretchesOf("x")).toEqual([{ days: 2, returned: false }]);
    expect(workedDays(events())).toEqual(["2026-10-02", "2026-10-05", "2026-10-06"]);
  });

  test("a commit it attached is someone's work, so it is a return", () => {
    open(on(0), "x");
    projectWorkedOn([1, 2, 3]);
    record(on(4), "x", "attach", { kind: "commit", ref: "abc1234" });

    expect(longOnes(stretchesOf("x"))).toEqual([{ days: 3, returned: true }]);
  });
});
