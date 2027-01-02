import { describe, expect, test } from "bun:test";
import type { AdaptationRule } from "../src/opinions/adaptation-rules";
import type { RequestedTurn } from "../src/opinions/adaptation-turns";
import {
  drafterRequest,
  evidenceOf,
  parseDraft,
  shownOf,
} from "../src/opinions/rule-drafter";

const correction = (n: number, over: Partial<RequestedTurn> = {}): RequestedTurn => ({
  ts: new Date(Date.UTC(2026, 9, n)).toISOString(),
  session: "s1",
  prompt: `request ${n}`,
  replyEnd: `reply ${n}`,
  message: `message ${n}`,
  reaction: "corrected",
  issue: `issue ${n}`,
  confirmed: true,
  ...over,
});

const corrections = (count: number) =>
  Array.from({ length: count }, (_, n) => correction(n + 1));

const rule = (over: Partial<AdaptationRule>): AdaptationRule => ({
  id: "r1",
  when: "Deleting files",
  steering: "Ask first.",
  evidence: [],
  status: "approved",
  delivery: "always",
  createdAt: "2026-10-01T10:00:00.000Z",
  ...over,
});

const userText = (shown: RequestedTurn[], rules: AdaptationRule[] = []) =>
  drafterRequest("unverified-claim", shown, rules).user;

describe("what the one call is given", () => {
  test("the newest twenty corrections, oldest first", () => {
    const shown = shownOf(corrections(50));

    expect(shown.map((c) => c.message)).toEqual(
      corrections(50)
        .slice(30)
        .map((c) => c.message)
    );
  });

  test("the kind with its meaning, and each correction numbered from one", () => {
    const text = userText(corrections(2));

    expect(text).toStartWith(
      "Kind of mistake: unverified-claim: the reply stated a fact"
    );
    expect(text).toContain(
      [
        '<correction n="2">',
        "<request>request 2</request>",
        "<reply_end>reply 2</reply_end>",
        "<user_message>message 2</user_message>",
        "<first_reader>issue 2</first_reader>",
        "</correction>",
      ].join("\n")
    );
  });

  test("a correction whose request is not known leaves it out", () => {
    expect(userText([correction(1, { prompt: "" })])).not.toContain("<request>");
  });

  test("a few thousand tokens at most, however long the messages are", () => {
    const long = "x".repeat(800);
    const shown = corrections(20).map((c) => ({
      ...c,
      prompt: long,
      replyEnd: `start ${long}end`,
      message: long,
    }));

    expect(userText(shown).length / 4).toBeLessThan(8_500);
    expect(userText(shown)).toContain("xend</reply_end>");
    expect(userText(shown)).not.toContain("start x");
  });

  test("the rules in force, the refused and the retired ones, each called what it is", () => {
    const text = userText(corrections(1), [
      rule({}),
      rule({ when: "Naming a file", status: "denied", delivery: undefined }),
      rule({ when: "Sending mail", status: "retired" }),
    ]);

    expect(text.split("The user's rules:\n")[1]).toBe(
      [
        "- in force: Deleting files: Ask first.",
        "- refused: Naming a file: Ask first.",
        "- retired: Sending mail: Ask first.",
      ].join("\n")
    );
  });

  test("no draft that lapsed or was set aside, as the user said nothing about it", () => {
    const unanswered = [rule({ status: "lapsed" }), rule({ status: "set-aside" })];

    expect(userText(corrections(1), unanswered)).toEndWith("The user's rules:\nnone");
    expect(userText(corrections(1))).toEndWith("The user's rules:\nnone");
  });

  test("that a retired rule bars only the same rule, while a refused one bars its topic", () => {
    const { system } = drafterRequest("no-verdict", corrections(1), []);

    expect(system).toContain(
      "A refused rule counts as well: the user does not want to be asked again. A retired rule counts only when yours would say the same in other words; it did not work out, so a clearly different instruction for the same mistakes is a rule."
    );
  });

  test("a tier, never a model", () => {
    expect(drafterRequest("no-verdict", corrections(1), [], "s1")).toMatchObject({
      tier: "medium",
      caller: "rule-drafter",
      sessionId: "s1",
    });
  });
});

describe("what its answer comes to", () => {
  const shown = corrections(10);
  const answer = (over: Record<string, unknown> = {}) =>
    JSON.stringify({
      reason: "The reply claims a run that never happened.",
      answer: "rule",
      when: " Reporting a test result ",
      steering: " Quote the run. ",
      cites: [1, 2, 3, 4, 5, 9],
      ...over,
    });

  test("a rule that cites more than half of the corrections is drafted", () => {
    expect(parseDraft(answer(), shown)).toEqual({
      outcome: "drafted",
      rule: {
        when: "Reporting a test result",
        steering: "Quote the run.",
        cited: [1, 2, 3, 4, 5, 9].map((n) => shown[n - 1]),
      },
    });
  });

  test("a rule that cites half of them or less is not, whatever the model says", () => {
    const nothing = { outcome: "nothing-shared" as const };

    expect(parseDraft(answer({ cites: [1, 2, 3, 4, 5] }), shown)).toEqual(nothing);
    expect(parseDraft(answer({ cites: [1, 1, 1, 1, 1, 1] }), shown)).toEqual(nothing);
    expect(parseDraft(answer({ cites: [0, 11, 12, 13, 14, 15] }), shown)).toEqual(
      nothing
    );
    expect(parseDraft(answer({ cites: "all" }), shown)).toEqual(nothing);
  });

  test.each(["not-mistakes", "already-covered", "nothing-shared"])(
    "no rule is an answer: %s",
    (reason) => {
      expect(parseDraft(answer({ answer: reason, cites: [] }), shown)).toEqual({
        outcome: reason as "not-mistakes",
      });
    }
  );

  test("anything else is unusable", () => {
    const outputs = [
      "no idea",
      "null",
      "[]",
      answer({ answer: "maybe" }),
      answer({ steering: " " }),
      answer({ when: undefined }),
    ];

    for (const output of outputs)
      expect(parseDraft(output, shown)).toEqual({ outcome: "unusable" });
  });

  test("the evidence is the newest five cited, each message cut", () => {
    const cited = [...corrections(6), correction(7, { message: "y".repeat(900) })];

    expect(evidenceOf(cited)).toEqual([
      "issue 3: message 3",
      "issue 4: message 4",
      "issue 5: message 5",
      "issue 6: message 6",
      `issue 7: ${"y".repeat(200)}`,
    ]);
  });
});
