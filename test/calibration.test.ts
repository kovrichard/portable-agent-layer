import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { appendTurn, type TurnInput } from "../src/opinions/adaptation-turns";
import {
  calibrationLabels,
  deckItems,
  deckView,
  isDeck,
  isLabelWrite,
  recordLabel,
  splitOf,
} from "../src/opinions/calibration";
import {
  judgeCallFor,
  metrics,
  type ScoredCase,
  scoreCases,
  scoreDeck,
  scoredCases,
} from "../src/opinions/calibration-score";
import { freshTestDir } from "./lib/test-home";

const NOW = new Date("2026-11-28T12:00:00.000Z");
const DECK = "correction-check";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

function turn(index: number, flagged: boolean, extra: Partial<TurnInput> = {}): void {
  appendTurn(
    {
      session: "s1",
      message: `message ${index}`,
      replyEnd: `reply ${index}`,
      reaction: flagged ? "corrected" : "follow-up",
      issue: "",
      ...(flagged ? { confirmed: true } : {}),
      ...extra,
    },
    new Date(NOW.getTime() - (20 - index) * 60_000)
  );
}

function seed(flagged: number, unflagged: number): void {
  for (let i = 0; i < flagged; i++) turn(i, true);

  for (let i = 0; i < unflagged; i++) turn(flagged + i, false);
}

describe("the deck", () => {
  test("knows its decks and answers", () => {
    expect(isDeck("correction-check")).toBe(true);
    expect(isDeck("reaction")).toBe(false);
    expect(["correction", "not", "skip", "undone"].every(isLabelWrite)).toBe(true);
    expect(isLabelWrite("maybe")).toBe(false);
  });

  test("a card is blind: it carries the exchange and no verdict", () => {
    seed(1, 0);

    const card = deckView(DECK, NOW).card;

    expect(card && Object.keys(card).sort()).toEqual([
      "earlier",
      "interrupted",
      "item",
      "message",
      "replyEnd",
    ]);
    expect(card?.message).toBe("message 0");
    expect(card?.replyEnd).toBe("reply 0");
  });

  test("shows the user's message before the reply as context", () => {
    seed(0, 2);

    const items = deckItems(NOW);
    const second = items.find((item) => item.turn.message === "message 1");

    expect(second?.turn.prompt).toBe("message 0");
  });

  test("alternates turns the pipeline flagged with ones it did not", () => {
    seed(3, 5);
    const flaggedOf = new Map(deckItems(NOW).map((item) => [item.key, item.flagged]));
    const seen: boolean[] = [];

    for (let i = 0; i < 6; i++) {
      const card = deckView(DECK, NOW).card;
      if (!card) break;
      seen.push(flaggedOf.get(card.item) === true);
      recordLabel(DECK, card.item, "not");
    }

    expect(seen).toEqual([true, false, true, false, true, false]);
  });

  test("marks a turn the user sent while the reply was still being written", () => {
    seed(0, 2);
    const [first] = deckItems(NOW);
    appendEvent(
      "turn",
      { interrupted: true },
      { session: first.turn.session, ts: first.turn.ts }
    );

    const marked = deckItems(NOW).map((item) => [item.turn.message, item.interrupted]);

    expect(marked).toEqual([
      [first.turn.message, true],
      [first.turn.message === "message 0" ? "message 1" : "message 0", false],
    ]);
  });

  test("a correction the second check rejected counts as not flagged", () => {
    turn(0, false, { reaction: "corrected", confirmed: false });

    expect(deckItems(NOW)[0].flagged).toBe(false);
  });

  test("leaves out a turn with no message or no reply", () => {
    turn(0, false, { message: "  " });
    turn(1, false, { replyEnd: "" });

    expect(deckItems(NOW)).toEqual([]);
  });

  test("counts labels and skips, and says when the deck is done", () => {
    seed(1, 1);
    const first = deckView(DECK, NOW);
    recordLabel(DECK, first.card?.item ?? "", "correction");
    const second = deckView(DECK, NOW);
    recordLabel(DECK, second.card?.item ?? "", "skip");

    const done = deckView(DECK, NOW);

    expect(done).toEqual({
      deck: DECK,
      card: null,
      labelled: 1,
      skipped: 1,
      remaining: 0,
    });
  });

  test("undo brings the card back", () => {
    seed(1, 1);
    const item = deckView(DECK, NOW).card?.item ?? "";
    recordLabel(DECK, item, "not");

    recordLabel(DECK, item, "undone");

    expect(deckView(DECK, NOW).card?.item).toBe(item);
    expect(calibrationLabels(DECK).size).toBe(0);
  });

  test("the newest label of an item wins", () => {
    recordLabel(DECK, "x", "not");
    recordLabel(DECK, "x", "correction");

    expect(calibrationLabels(DECK).get("x")).toBe("correction");
  });

  test("the split is stable and puts about a third in validation", () => {
    const keys = Array.from({ length: 600 }, (_, i) => `s ${i}`);
    const validation = keys.filter((key) => splitOf(key) === "validation").length;

    expect(keys.map(splitOf)).toEqual(keys.map(splitOf));
    expect(validation).toBeGreaterThan(150);
    expect(validation).toBeLessThan(250);
  });
});

const scored = (
  truth: boolean,
  flagged: boolean,
  jev: number | null,
  weight = 1
): ScoredCase => ({
  truth,
  flagged,
  jev,
  weight,
});

describe("scoring", () => {
  test("precision, recall and F1 count weighted cases", () => {
    const cases = [
      scored(true, true, null, 2),
      scored(false, true, null, 2),
      scored(true, false, null, 1),
      scored(false, false, null, 5),
    ];

    expect(metrics(cases, (c) => c.flagged)).toEqual({
      precision: 0.5,
      recall: 0.67,
      f1: 0.57,
    });
  });

  test("nothing said and nothing true scores zero, not NaN", () => {
    expect(metrics([scored(false, false, null)], () => false)).toEqual({
      precision: 0,
      recall: 0,
      f1: 0,
    });
  });

  test("the cascade lets Jev decide outside the band and the pipeline inside it", () => {
    const cases = [
      scored(false, true, 0.1),
      scored(true, false, 0.9),
      scored(true, true, 0.5),
      scored(false, false, 0.5),
    ];

    const score = scoreCases(DECK, "test", cases, { low: 0.3, high: 0.8 });

    expect(score.cascade).toEqual({ precision: 1, recall: 1, f1: 1 });
    expect(score.pipeline).toEqual({ precision: 0.5, recall: 0.5, f1: 0.5 });
    expect(score.jev).toEqual({ precision: 0.67, recall: 1, f1: 0.8 });
    expect(score.jevAloneShare).toBe(0.5);
    expect(score.jevAloneWrong).toBe(0);
    expect(score.corrections).toBe(2);
  });

  test("the band's edges: low goes to the pipeline, high is Jev's correction", () => {
    const band = { low: 0.3, high: 0.8 };
    const atLow = scoreCases(DECK, "test", [scored(true, true, 0.3)], band);
    const atHigh = scoreCases(DECK, "test", [scored(true, false, 0.8)], band);
    const atHalf = scoreCases(DECK, "test", [scored(true, false, 0.5)], band);

    expect(atLow.jevAloneShare).toBe(0);
    expect(atHigh.cascade?.recall).toBe(1);
    expect(atHigh.jevAloneWrong).toBe(0);
    expect(atHalf.jev?.recall).toBe(1);
  });

  test("the share Jev decides alone is weighted", () => {
    const cases = [scored(false, false, 0.1, 3), scored(false, false, 0.5, 1)];

    expect(scoreCases(DECK, "test", cases, { low: 0.3, high: 0.8 }).jevAloneShare).toBe(
      0.75
    );
  });

  test("Jev alone is wrong when its confident answer misses the label", () => {
    const score = scoreCases(DECK, "test", [scored(true, true, 0.05)], {
      low: 0.3,
      high: 0.8,
    });

    expect(score.jevAloneWrong).toBe(1);
  });

  test("with no Jev answers only the pipeline is scored", () => {
    const score = scoreCases(DECK, "test", [scored(true, true, null)], {
      low: 0.3,
      high: 0.8,
    });

    expect(score.jev).toBeNull();
    expect(score.cascade).toBeNull();
    expect(score.jevAloneShare).toBeNull();
  });

  test("each stratum is weighted back to its share of the deck", () => {
    seed(2, 6);
    const items = deckItems(NOW);
    const picked = [
      items.find((i) => i.flagged),
      ...items.filter((i) => !i.flagged).slice(0, 2),
    ];
    const labels = new Map(picked.map((i) => [i?.key ?? "", "not" as const]));

    const cases = scoredCases(items, labels, []);

    expect(cases.map((c) => [c.flagged, c.weight]).sort()).toEqual([
      [false, 3],
      [false, 3],
      [true, 2],
    ]);
  });

  test("skips and unlabelled turns are left out", () => {
    seed(1, 1);
    const items = deckItems(NOW);

    expect(scoredCases(items, new Map([[items[0].key, "skip" as const]]), [])).toEqual(
      []
    );
  });
});

describe("matching a turn to its judge call", () => {
  const call = (
    session: string,
    offsetMs: number,
    noul: number | null,
    failure: string | null = null
  ) => ({
    session,
    ts: new Date(NOW.getTime() + offsetMs).toISOString(),
    caller: DECK,
    failure,
    systemOneAnswers: noul === null ? undefined : { corrected: { type: "noul", noul } },
  });

  test("takes the nearest call of the same session within two minutes after the turn", () => {
    appendTurn(
      { session: "s1", message: "m", replyEnd: "r", reaction: "follow-up", issue: "" },
      NOW
    );
    const [item] = deckItems(NOW);
    const calls = [
      call("s1", -1000, 0.9),
      call("s2", 5000, 0.9),
      call("s1", 12_000, 0.7),
      call("s1", 40_000, 0.2),
      call("s1", 121_000, 0.9),
    ] as never[];
    const tsOf = (found: unknown) => (found as { ts: string } | null)?.ts;
    const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

    expect(tsOf(judgeCallFor(item, calls))).toBe(at(12_000));
    expect(judgeCallFor(item, [call("s1", 121_000, 0.9)] as never[])).toBeNull();
    expect(tsOf(judgeCallFor(item, [call("s1", 0, 0.9)] as never[]))).toBe(at(0));
    expect(tsOf(judgeCallFor(item, [call("s1", 120_000, 0.9)] as never[]))).toBe(
      at(120_000)
    );
    expect(
      tsOf(
        judgeCallFor(item, [call("s1", 30_000, 0.9), call("s1", 30_000, 0.1)] as never[])
      )
    ).toBe(at(30_000));
  });

  test("reads Jev's probability only from a call that did not fail", () => {
    appendTurn(
      { session: "s1", message: "m", replyEnd: "r", reaction: "follow-up", issue: "" },
      NOW
    );
    const items = deckItems(NOW);
    const labels = new Map([[items[0].key, "not" as const]]);
    const jevOf = (c: unknown) => scoredCases(items, labels, [c] as never[])[0].jev;

    expect(jevOf(call("s1", 5000, 0.4))).toBe(0.4);
    expect(jevOf(call("s1", 5000, 0.4, "timeout"))).toBeNull();
    expect(jevOf(call("s1", 5000, null))).toBeNull();
    expect(
      jevOf({ ...call("s1", 5000, null), systemOneAnswers: { other: {} } })
    ).toBeNull();
    expect(scoredCases(items, labels, [])[0]).toMatchObject({ truth: false, jev: null });
  });

  test("scores a labelled deck from bronze end to end", () => {
    for (let i = 0; i < 12; i++) {
      const at = new Date(NOW.getTime() - (30 - i) * 60_000);
      appendTurn(
        {
          session: `s${i}`,
          message: `m${i}`,
          replyEnd: `r${i}`,
          reaction: "corrected",
          issue: "",
          confirmed: true,
        },
        at
      );
      appendEvent(
        "judge_call",
        {
          caller: DECK,
          failure: null,
          systemOneAnswers: { corrected: { type: "noul", noul: 0.95 } },
        },
        { session: `s${i}`, ts: new Date(at.getTime() + 10_000).toISOString() }
      );
    }

    for (const item of deckItems(NOW)) recordLabel(DECK, item.key, "correction");

    appendEvent(
      "judge_call",
      {
        caller: "reaction",
        failure: null,
        systemOneAnswers: { corrected: { noul: 0.01 } },
      },
      { session: "s0", ts: new Date(NOW.getTime() - 30 * 60_000 + 5000).toISOString() }
    );
    const band = { low: 0.3, high: 0.8 };
    const test = scoreDeck(DECK, "test", band, NOW);
    const validation = scoreDeck(DECK, "validation", band, NOW);
    const inSplit = (split: string) =>
      deckItems(NOW).filter((item) => splitOf(item.key) === split).length;

    expect([test.cases, validation.cases]).toEqual([
      inSplit("test"),
      inSplit("validation"),
    ]);
    expect(test.cases + validation.cases).toBe(12);
    expect(test.jevAloneShare).toBe(1);
    expect(test.cascade).toEqual({ precision: 1, recall: 1, f1: 1 });
  });
});
