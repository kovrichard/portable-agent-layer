import { beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type CandidateInput,
  readCandidates,
  recordCandidate,
  reproveWaiting,
} from "../src/opinions/adaptation-candidates";
import { decideRule, readRules } from "../src/opinions/adaptation-rules";
import type { RequestedTurn } from "../src/opinions/adaptation-turns";
import { CORRECTION_KINDS_VERSION } from "../src/opinions/correction-kind";
import { freshTestDir } from "./lib/test-home";

let HOME: string;

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = HOME;
});

const candidate: CandidateInput = {
  when: "Reporting that tests pass",
  trigger: { side: "reply", pattern: "tests? pass" },
  steering: "Run the tests and quote the result before saying they pass.",
  check: "The reply quotes a test run.",
  evidence: ["claimed tests pass: they never ran"],
};

const turn = (over: Partial<RequestedTurn>): RequestedTurn => ({
  ts: "2026-10-07T08:00:00.000Z",
  session: "s1",
  message: "next please",
  replyEnd: "Renamed the key.",
  reaction: "follow-up",
  issue: "",
  prompt: "",
  ...over,
});

const corrections = [
  turn({ reaction: "corrected", confirmed: true, replyEnd: "All tests pass." }),
  turn({ reaction: "corrected", confirmed: true, replyEnd: "Tests pass now." }),
];
const ordinary = (count: number) => Array.from({ length: count }, () => turn({}));
const loud = Array.from({ length: 20 }, () => turn({ replyEnd: "tests pass" }));

const KIND = "unverified-claim";
const kinded: CandidateInput = { ...candidate, kind: KIND };
const ofKind = (count: number) =>
  Array.from({ length: count }, () =>
    turn({
      reaction: "corrected",
      confirmed: true,
      replyEnd: "All tests pass.",
      correctionKind: {
        kind: KIND,
        suggested: "",
        description: "",
        version: CORRECTION_KINDS_VERSION,
      },
    })
  );

describe("recordCandidate", () => {
  test("no file reads as no candidates", () => {
    expect(readCandidates()).toEqual([]);
  });

  test("a proven candidate becomes a draft rule carrying its proof", () => {
    const recorded = recordCandidate(candidate, [...corrections, ...ordinary(20)]);

    expect(recorded.verdict).toBe("passed");
    expect(readRules()).toMatchObject([
      {
        status: "draft",
        when: candidate.when,
        check: candidate.check,
        proof: { firedCorrections: 2, corrections: 2, firedOrdinary: 0, ordinary: 20 },
      },
    ]);
  });

  test("a failed candidate becomes a draft that can only be kept as an opinion", () => {
    recordCandidate(kinded, [...ofKind(5), ...loud]);

    expect(readCandidates()[0]).toMatchObject({ verdict: "failed" });
    expect(readRules()).toMatchObject([{ status: "draft", offer: "opinion-only" }]);
  });

  test("a failed candidate whose kind has too few corrections becomes no draft", () => {
    recordCandidate(kinded, [...ofKind(4), ...loud]);

    expect(readCandidates()[0]).toMatchObject({ verdict: "failed" });
    expect(readRules()).toEqual([]);
  });

  test("other kinds, stale labels and unconfirmed turns do not count as its kind's corrections", () => {
    const [fifth] = ofKind(1);
    const label = (over: object) => ({
      ...fifth,
      correctionKind: { ...fifth.correctionKind, ...over },
    });
    const notCounted = [
      label({ kind: "off-instruction" }),
      label({ version: CORRECTION_KINDS_VERSION - 1 }),
      { ...fifth, confirmed: false },
    ] as RequestedTurn[];

    recordCandidate(kinded, [...ofKind(4), ...notCounted, ...loud]);
    expect(readRules()).toEqual([]);
    recordCandidate(kinded, [...ofKind(4), ...notCounted, fifth, ...loud]);
    expect(readRules()).toHaveLength(1);
  });

  test("a failed candidate without a kind becomes no draft", () => {
    recordCandidate(candidate, [...ofKind(5), ...loud]);

    expect(readRules()).toEqual([]);
  });

  test("a proven candidate can be kept as an opinion however few corrections its kind has", () => {
    recordCandidate(kinded, [...ofKind(4), ...ordinary(20)]);
    const [draft] = readRules();

    expect(draft.offer).toBeUndefined();
    expect(draft).not.toHaveProperty("opinionGate");
    expect(decideRule(draft.id, "opinion").ok).toBe(true);
  });

  test("a second candidate of a kind is offered like the first", () => {
    recordCandidate(kinded, [...ofKind(5), ...loud]);
    recordCandidate({ ...kinded, when: "again" }, [...ofKind(6), ...loud]);

    expect(readRules().map((r) => decideRule(r.id, "opinion").ok)).toEqual([true, true]);
    expect(readRules()[1]).not.toHaveProperty("opinionGate");
  });

  test("a candidate without a trigger skips the proof and is offered as an opinion", () => {
    const { trigger: _trigger, ...opinion } = kinded;

    const recorded = recordCandidate(opinion, [...ofKind(5), ...ordinary(20)]);

    expect(recorded.verdict).toBe("untriggered");
    expect(recorded).not.toHaveProperty("proof");
    expect(readRules()).toMatchObject([{ status: "draft", offer: "opinion-only" }]);
  });

  test("a candidate without a trigger needs its kind to recur like a failed one", () => {
    const { trigger: _trigger, ...opinion } = kinded;

    recordCandidate(opinion, [...ofKind(4), ...ordinary(20)]);

    expect(readRules()).toEqual([]);
  });

  test("a candidate without a trigger is not proven again", () => {
    const { trigger: _trigger, ...opinion } = kinded;
    recordCandidate(opinion, [...ofKind(5), ...ordinary(5)]);

    reproveWaiting([...ofKind(5), ...ordinary(30)]);

    expect(readCandidates()[0].verdict).toBe("untriggered");
    expect(readRules()).toHaveLength(1);
  });

  test("a failed widening becomes no draft", () => {
    recordCandidate({ ...candidate, widens: "r1" }, [corrections[0], ...loud]);

    expect(readCandidates()[0]).toMatchObject({ verdict: "failed" });
    expect(readRules()).toEqual([]);
  });

  test("a proven candidate is offered as a rule", () => {
    recordCandidate(candidate, [...corrections, ...ordinary(20)]);

    expect(readRules()[0].offer).toBeUndefined();
  });

  test("a candidate without enough ordinary turns waits", () => {
    recordCandidate(candidate, [...corrections, ...ordinary(5)]);

    expect(readCandidates()[0]).toMatchObject({ verdict: "waiting" });
    expect(readRules()).toEqual([]);
  });

  test("a widening needs only the one correction its rule missed", () => {
    const widening = { ...candidate, widens: "r1" };

    recordCandidate(widening, [corrections[0], ...ordinary(20)]);

    expect(readRules()).toMatchObject([{ status: "draft", widens: "r1" }]);
  });

  test("a new rule firing on one correction still fails", () => {
    recordCandidate(candidate, [corrections[0], ...ordinary(20)]);

    expect(readCandidates()[0]).toMatchObject({ verdict: "failed" });
  });

  test("a broken line is skipped", () => {
    recordCandidate({ ...candidate, when: "first" }, corrections);
    appendFileSync(
      resolve(HOME, "records", "rule-candidates", "candidates.jsonl"),
      "{ broken\n"
    );
    recordCandidate({ ...candidate, when: "second" }, corrections);

    expect(readCandidates().map((c) => c.when)).toEqual(["first", "second"]);
  });
});

describe("reproveWaiting", () => {
  const file = () => resolve(HOME, "records", "rule-candidates", "candidates.jsonl");

  test("appends the new proof instead of rewriting, and reading keeps it", () => {
    recordCandidate(candidate, [...corrections, ...ordinary(5)]);
    const before = readFileSync(file(), "utf-8");

    reproveWaiting([...corrections, ...ordinary(25)], new Date("2026-11-27T10:00:00Z"));

    expect(readFileSync(file(), "utf-8").startsWith(before)).toBe(true);
    expect(readCandidates()).toMatchObject([
      { verdict: "passed", provedAt: "2026-11-27T10:00:00.000Z" },
    ]);
  });

  test("a proof that did not change appends nothing", () => {
    recordCandidate(candidate, [...corrections, ...ordinary(5)]);
    const before = readFileSync(file(), "utf-8");

    reproveWaiting([...corrections, ...ordinary(5)]);

    expect(readFileSync(file(), "utf-8")).toBe(before);
  });

  test("the newest proof wins whatever order two machines' lines arrive in", () => {
    recordCandidate(candidate, [...corrections, ...ordinary(5)]);
    const [waiting] = readCandidates();
    const proofAt = (provedAt: string, ordinaryTurns: number) =>
      `${JSON.stringify({ ...waiting, proof: { ...("proof" in waiting && waiting.proof), ordinary: ordinaryTurns }, provedAt })}\n`;
    appendFileSync(file(), proofAt("2026-11-27T12:00:00.000Z", 9));
    appendFileSync(file(), proofAt("2026-11-27T11:00:00.000Z", 7));

    expect(readCandidates()).toMatchObject([{ proof: { ordinary: 9 } }]);
  });

  test("a waiting candidate is promoted once the log has enough ordinary turns", () => {
    recordCandidate(candidate, [...corrections, ...ordinary(5)]);

    reproveWaiting([...corrections, ...ordinary(25)]);

    expect(readCandidates()[0]).toMatchObject({
      verdict: "passed",
      proof: { ordinary: 25 },
    });
    expect(readRules()).toHaveLength(1);
  });

  test("a waiting candidate that fails is judged by how often its kind recurred by then", () => {
    recordCandidate(kinded, [...ofKind(2), ...ordinary(5)]);

    reproveWaiting([...ofKind(5), ...loud]);

    expect(readCandidates()[0]).toMatchObject({ verdict: "failed" });
    expect(readRules()).toMatchObject([{ status: "draft", offer: "opinion-only" }]);
  });

  test("a waiting widening is proven again as a widening", () => {
    const widening = { ...candidate, widens: "r1" };
    recordCandidate(widening, [corrections[0], ...ordinary(5)]);

    reproveWaiting([corrections[0], ...ordinary(20)]);

    expect(readCandidates()[0]).toMatchObject({ verdict: "passed" });
  });

  test("a waiting candidate that still lacks turns stays waiting", () => {
    recordCandidate(candidate, [...corrections, ...ordinary(5)]);

    reproveWaiting([...corrections, ...ordinary(10)]);

    expect(readCandidates()[0]).toMatchObject({ verdict: "waiting" });
    expect(readRules()).toEqual([]);
  });

  test("a decided candidate is not proven again", () => {
    recordCandidate(candidate, [...corrections, ...ordinary(20)]);
    recordCandidate({ ...candidate, when: "waiting" }, [...corrections, ...ordinary(5)]);

    reproveWaiting([...corrections, ...ordinary(30)]);

    expect(readCandidates()[0]).toMatchObject({ proof: { ordinary: 20 } });
    expect(readRules()).toHaveLength(2);
  });
});
