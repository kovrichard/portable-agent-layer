import { describe, expect, test } from "bun:test";
import type { Turn } from "../src/opinions/adaptation-turns";
import { CORRECTION_KINDS_VERSION } from "../src/opinions/correction-kind";
import { type DraftEvent, dueKind } from "../src/opinions/draft-due";

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 9, 1);
const day = (n: number) => new Date(START + n * DAY_MS).toISOString();

interface Labelled extends Partial<Turn> {
  version?: number;
}

const corrected = (
  kind: string,
  at: string,
  { version = CORRECTION_KINDS_VERSION, ...over }: Labelled = {}
): Turn => ({
  ts: at,
  session: "s1",
  message: "no",
  replyEnd: "Done.",
  reaction: "corrected",
  issue: "wrong",
  confirmed: true,
  correctionKind: { kind, suggested: "", description: "", version },
  ...over,
});

/** Corrections of a kind on day `from`, `from` + 1 and so on. */
const run = (kind: string, count: number, from = 0, over: Labelled = {}) =>
  Array.from({ length: count }, (_, n) => corrected(kind, day(from + n), over));

const event = (
  type: DraftEvent["type"],
  ts: string,
  fields: Record<string, unknown>
): DraftEvent => ({ type, ts, ...fields });

const looked = (kind: string, at: number, outcome = "nothing-shared") =>
  event("rule_draft", day(at), { kind, outcome });

/** One draft of a kind and the user's answer to it. */
const answered = (kind: string, decision: string, at: number) => [
  event("rule_draft", day(at), { kind, outcome: "drafted", rule: `${kind} ${at}` }),
  event("rule_decision", day(at), { rule: `${kind} ${at}`, decision }),
];

/** A draft made on one day that nobody answered until it lapsed on another. */
const lapsed = (kind: string, drafted: number, at: number) => [
  event("rule_draft", day(drafted), { kind, outcome: "drafted", rule: `${kind} lapsed` }),
  event("rule_decision", day(at), { rule: `${kind} lapsed`, decision: "lapsed" }),
];

/** How many corrections after the answers make the kind due. */
function numberAfter(...decisions: string[]): number {
  const events = decisions.flatMap((decision, n) =>
    answered("no-verdict", decision, n - decisions.length)
  );

  for (let count = 1; count <= 500; count++)
    if (dueKind(run("no-verdict", count), events, new Date(day(500)))) return count;

  return Number.POSITIVE_INFINITY;
}

describe("when a kind of correction is due for a rule", () => {
  test("at its twentieth correction, and not before", () => {
    expect(dueKind(run("no-verdict", 19), [])).toBeNull();
    expect(dueKind(run("no-verdict", 20), [])).toMatchObject({
      kind: "no-verdict",
      number: 20,
    });
  });

  test("each kind is counted on its own", () => {
    const turns = [...run("no-verdict", 19), ...run("stopped-short", 19)];

    expect(dueKind(turns, [])).toBeNull();
    expect(dueKind([...turns, ...run("stopped-short", 1, 40)], [])?.kind).toBe(
      "stopped-short"
    );
  });

  test("other never makes one due, however often it comes", () => {
    expect(dueKind(run("other", 400), [])).toBeNull();
  });

  test("an unconfirmed correction and a label of an older kind set do not count", () => {
    const turns = [
      ...run("no-verdict", 19),
      ...run("no-verdict", 5, 30, { confirmed: false }),
      ...run("no-verdict", 5, 40, { version: CORRECTION_KINDS_VERSION - 1 }),
      ...run("no-verdict", 5, 50, { correctionKind: undefined }),
    ];

    expect(dueKind(turns, [])).toBeNull();
  });

  test.each(["drafted", "not-mistakes", "already-covered", "nothing-shared", "unusable"])(
    "the count of a kind starts again after PAL looked at it: %s",
    (outcome) => {
      const events = [looked("no-verdict", 15, outcome)];

      expect(dueKind(run("no-verdict", 35), events)).toBeNull();
      expect(dueKind(run("no-verdict", 36), events)?.corrections).toHaveLength(20);
    }
  );

  test("a lapsed draft starts the count of its kind again, from the day it lapsed", () => {
    const events = [
      ...answered("no-verdict", "approved", 1),
      ...lapsed("no-verdict", 2, 12),
    ];

    expect(dueKind(run("no-verdict", 22), events)).toBeNull();
    expect(dueKind(run("no-verdict", 23), events)?.corrections).toHaveLength(10);
    expect(dueKind(run("stopped-short", 20), events)?.corrections).toHaveLength(20);
  });

  test("a lapse restarts the count also when a second session had looked after the draft", () => {
    const [drafted, lapse] = lapsed("no-verdict", 2, 22);
    const overtaken = looked("no-verdict", 2.1, "overtaken");
    const events = [drafted, overtaken, lapse];

    expect(dueKind(run("no-verdict", 42), events)).toBeNull();
    expect(dueKind(run("no-verdict", 43), events)?.corrections).toHaveLength(20);
  });

  test("a correction stamped later than now is not counted yet", () => {
    const now = new Date(day(19));

    expect(dueKind(run("no-verdict", 19), [], now)).toBeNull();
    expect(
      dueKind([...run("no-verdict", 19), ...run("no-verdict", 9, 900)], [], now)
    ).toBe(null);
    expect(dueKind(run("no-verdict", 20), [], now)?.corrections).toHaveLength(20);
  });

  test("a look stamped later than now does not hide the corrections made until then", () => {
    const events = [looked("no-verdict", 900)];

    expect(dueKind(run("no-verdict", 20), events, new Date(day(30)))?.kind).toBe(
      "no-verdict"
    );
  });

  test("looking at one kind leaves the count of the others", () => {
    const events = [looked("no-verdict", 30)];

    expect(dueKind(run("stopped-short", 20), events)?.kind).toBe("stopped-short");
  });

  test("of two due kinds, the one furthest past its number comes first", () => {
    const events = [
      ...answered("no-verdict", "denied", -2),
      ...answered("stopped-short", "approved", -1),
    ];
    const turns = [...run("no-verdict", 45), ...run("stopped-short", 15)];

    expect(dueKind(turns, events)?.kind).toBe("stopped-short");
  });

  test("hands over the corrections counted, oldest first", () => {
    const due = dueKind(run("no-verdict", 23), [looked("no-verdict", 2)]);

    expect(due?.corrections.map((c) => c.ts)).toEqual(
      Array.from({ length: 20 }, (_, n) => day(n + 3))
    );
  });
});

describe("the number a kind has to reach", () => {
  test("doubles after a no and halves after a yes", () => {
    expect(numberAfter("denied")).toBe(40);
    expect(numberAfter("denied", "denied")).toBe(80);
    expect(numberAfter("denied", "approved")).toBe(20);
    expect(numberAfter("approved")).toBe(10);
  });

  test("has a floor and a ceiling, and comes back from both in one answer", () => {
    expect(numberAfter("approved", "approved", "approved")).toBe(10);
    expect(numberAfter("approved", "approved", "denied")).toBe(20);
    const sixNoes = new Array(6).fill("denied");
    expect(numberAfter(...sixNoes)).toBe(160);
    expect(numberAfter(...sixNoes, "approved")).toBe(80);
  });

  test("counts a yes given on an earlier PAL, and no later change of the rule", () => {
    expect(numberAfter("opinion")).toBe(10);
    const events = [
      ...answered("no-verdict", "approved", -2),
      event("rule_decision", day(-1), { rule: "no-verdict -2", decision: "retired" }),
    ];

    expect(dueKind(run("no-verdict", 10), events)?.number).toBe(10);
  });

  test("an answer about one kind leaves the number of the others", () => {
    const events = answered("no-verdict", "denied", -1);

    expect(dueKind(run("stopped-short", 20), events)?.number).toBe(20);
  });

  test("a lapse is neither a no nor a yes", () => {
    expect(numberAfter("lapsed")).toBe(20);
    expect(numberAfter("denied", "lapsed")).toBe(40);
    expect(numberAfter("approved", "lapsed")).toBe(10);
  });

  test("an answer given after the lapse still counts", () => {
    const events = [
      ...lapsed("no-verdict", -9, -3),
      event("rule_decision", day(-2), {
        rule: "no-verdict lapsed",
        decision: "approved",
      }),
    ];

    expect(dueKind(run("no-verdict", 10), events)?.number).toBe(10);
  });

  test("no answer yet, or no rule found, leaves it as it was", () => {
    const events = [
      looked("no-verdict", -2, "already-covered"),
      event("rule_draft", day(-1), {
        kind: "no-verdict",
        outcome: "drafted",
        rule: "r9",
      }),
    ];

    expect(dueKind(run("no-verdict", 20), events)?.number).toBe(20);
  });
});
