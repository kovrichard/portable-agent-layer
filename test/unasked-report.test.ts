import { beforeEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { appendEvent } from "../src/bronze/events";
import { formatReport } from "../src/cli/mode";
import { setSetting } from "../src/cli/settings-command";
import {
  correctionsVerdictOf,
  type JudgedCommit,
  judgeCommits,
  keptVerdictOf,
  lastUnaskedPeriod,
  unaskedReport,
} from "../src/context/unasked-report";
import { reload, settingsPath } from "../src/core/settings";
import { appendTurn, type Turn } from "../src/opinions/adaptation-turns";
import { CORRECTION_KINDS_VERSION } from "../src/opinions/correction-kind";
import type { OpinionEffect } from "../src/opinions/correction-rates";
import { settingKeysTable, settingValuesTable } from "../src/silver/setting-changes";
import { verifySilver } from "../src/silver/silver";
import { unaskedWorkSince, unaskedWorkTable } from "../src/silver/unasked-work";
import { answerGitAsNotACheckout } from "./lib/fake-git";
import { freshTestDir } from "./lib/test-home";

answerGitAsNotACheckout(import.meta.path);

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  writeFileSync(settingsPath(), "{}");
  reload();
});

const at = (time: string) => `2026-12-10T${time}:00.000Z`;
const full = (short: string) => short.padEnd(40, "0");

function work(reply: string, ts: string, ...commits: string[]) {
  return { id: `${reply}:0`, reply, ts, text: "tests", commits };
}

function message(session: string, ts: string, kind?: string): Turn {
  const correction = kind && {
    confirmed: true,
    correctionKind: {
      kind,
      suggested: "",
      description: "",
      version: CORRECTION_KINDS_VERSION,
    },
  };

  return {
    ts,
    session,
    message: kind ? "why did you touch that?" : "thanks",
    replyEnd: "",
    reaction: kind ? "corrected" : "approved",
    issue: "",
    ...correction,
  };
}

const REPLY = { id: "r1", ts: at("10:00"), session: "s" };
const NOTHING = { work: [], replies: [REPLY], turns: [], reverts: [], held: null };
const outcomes = (judged: JudgedCommit[]) =>
  judged.map(({ commit, outcome }) => [commit, outcome]);

describe("one commit's outcome", () => {
  const listed = [work("r1", at("10:00"), "aaaaaaa")];

  test("waits until the user writes again in that session, then counts as kept", () => {
    const elsewhere = message("other", at("10:05"));
    const earlier = message("s", at("09:59"));

    expect(
      outcomes(judgeCommits({ ...NOTHING, work: listed, turns: [earlier, elsewhere] }))
    ).toEqual([["aaaaaaa", "waiting"]]);
    expect(
      outcomes(
        judgeCommits({ ...NOTHING, work: listed, turns: [message("s", at("10:05"))] })
      )
    ).toEqual([["aaaaaaa", "kept"]]);
  });

  test("is rejected by a correction in the next message, not in a later one", () => {
    const next = message("s", at("10:05"), "unverified-claim");

    expect(judgeCommits({ ...NOTHING, work: listed, turns: [next] })).toEqual([
      {
        commit: "aaaaaaa",
        ts: at("10:00"),
        text: "tests",
        outcome: "corrected",
        correction: { kind: "unverified-claim", message: "why did you touch that?" },
      },
    ]);
    expect(
      outcomes(
        judgeCommits({
          ...NOTHING,
          work: listed,
          turns: [
            message("s", at("10:05")),
            message("s", at("10:09"), "off-instruction"),
          ],
        })
      )
    ).toEqual([["aaaaaaa", "kept"]]);
  });

  test("a correction the second label did not confirm is none", () => {
    const doubted = { ...message("s", at("10:05"), "off-instruction"), confirmed: false };

    expect(
      outcomes(judgeCommits({ ...NOTHING, work: listed, turns: [doubted] }))
    ).toEqual([["aaaaaaa", "kept"]]);
  });

  test("is reverted, and kept again once the revert is reverted", () => {
    const revert = { id: "1", hash: full("bbbbbbb"), reverts: [full("aaaaaaa")] };
    const reapply = { id: "2", hash: full("ccccccc"), reverts: [full("bbbbbbb")] };
    const answered = {
      ...NOTHING,
      work: listed,
      turns: [message("s", at("10:05"))],
    };

    expect(outcomes(judgeCommits({ ...answered, reverts: [revert] }))).toEqual([
      ["aaaaaaa", "reverted"],
    ]);
    expect(outcomes(judgeCommits({ ...answered, reverts: [revert, reapply] }))).toEqual([
      ["aaaaaaa", "kept"],
    ]);
  });

  test("is gone when no branch holds it, unless git could not say", () => {
    const answered = { ...NOTHING, work: listed, turns: [message("s", at("10:05"))] };

    expect(outcomes(judgeCommits({ ...answered, held: [full("bbbbbbb")] }))).toEqual([
      ["aaaaaaa", "gone"],
    ]);
    expect(outcomes(judgeCommits({ ...answered, held: [full("aaaaaaa")] }))).toEqual([
      ["aaaaaaa", "kept"],
    ]);
  });
});

test("a commit is judged once, by the reply that named it first, however long its hash", () => {
  const judged = judgeCommits({
    ...NOTHING,
    work: [
      work("r1", at("10:00"), "aaaaaaa", "aaaaaaaa1"),
      work("r2", at("11:00"), full("aaaaaaa")),
      work("another project's reply", at("11:00"), "ddddddd"),
    ],
    replies: [REPLY, { id: "r2", ts: at("11:00"), session: "s" }],
    turns: [message("s", at("10:05")), message("s", at("11:05"), "off-instruction")],
  });

  expect(outcomes(judged)).toEqual([["aaaaaaa", "kept"]]);
});

describe("the bars", () => {
  test("nothing is said about the kept share before 30 judged commits", () => {
    expect(keptVerdictOf(0, 29)).toBe("too-early");
    expect(keptVerdictOf(21, 30)).toBe("met");
    expect(keptVerdictOf(20, 30)).toBe("under-bar");
    expect(keptVerdictOf(15, 30)).toBe("under-bar");
    expect(keptVerdictOf(14, 30)).toBe("stop");
  });

  test("corrections may go up by a fifth, once there is enough to compare", () => {
    const effect = (after: number, verdict: OpinionEffect["verdict"]) =>
      ({
        before: { turns: 500, count: 10, per100: 2 },
        after: { turns: 500, count: after * 5, per100: after },
        verdict,
      }) as OpinionEffect;

    expect(correctionsVerdictOf(effect(2.4, "not-lower"))).toBe("met");
    expect(correctionsVerdictOf(effect(1, "lower"))).toBe("met");
    expect(correctionsVerdictOf(effect(2.5, "not-lower"))).toBe("above-bar");
    expect(correctionsVerdictOf(effect(9, "too-early"))).toBe("too-early");
    expect(correctionsVerdictOf(effect(9, "too-few"))).toBe("too-early");
    expect(correctionsVerdictOf(effect(9, "stale-labels"))).toBe("too-early");
  });
});

describe("since when a project's agent acts unasked", () => {
  const setAt = (ts: string, key: string, value: unknown) =>
    appendEvent("setting", { key, change: "set" }, { ts, content: { value } });

  test("is unknown until it was set, and is the project's own say over the default", () => {
    setAt(at("08:00"), "telemetry.enabled", false);
    expect(lastUnaskedPeriod("shop")).toBeNull();

    setAt(at("09:00"), "mode.default", "proactive");
    setAt(at("10:00"), "mode.projects.blog", "reactive");

    expect(lastUnaskedPeriod("shop")).toEqual({ from: at("09:00"), to: null });
    expect(lastUnaskedPeriod("blog")).toEqual({ from: at("09:00"), to: at("10:00") });
  });

  test("starts again when it is set again, not when it is confirmed", () => {
    setAt(at("09:00"), "mode.projects.shop", "proactive");
    setAt(at("09:30"), "mode.projects.shop", "proactive");
    expect(lastUnaskedPeriod("shop")).toEqual({ from: at("09:00"), to: null });

    setAt(at("10:00"), "mode", { projects: { shop: "reactive" } });
    setAt(at("11:00"), "mode", { projects: { shop: "proactive" } });
    expect(lastUnaskedPeriod("shop")).toEqual({ from: at("11:00"), to: null });
  });

  test("is read from what pal cli settings set records", () => {
    setSetting("mode.projects.shop", "proactive");

    expect(lastUnaskedPeriod("shop")).toEqual({ from: expect.any(String), to: null });
  });
});

describe("the report over the event log", () => {
  const logReply = (id: string, ts: string, reply: string, project = "shop") =>
    appendEvent(
      "reply",
      { words: 1 },
      { id, ts, session: "s", project, content: { reply } }
    );

  const listing = (...lines: string[]) =>
    ["**Done without being asked**", ...lines.map((line) => `- ${line}`)].join("\n");

  const answer = (ts: string, kind?: string) => {
    const { ts: _ts, session, ...turn } = message("s", ts, kind);
    appendTurn({ session, ...turn }, new Date(ts));
  };

  const period = { from: at("09:00"), to: null };
  const now = new Date(at("20:00"));

  test("counts the project's own replies since the switch", () => {
    logReply("before", at("08:00"), listing("`eeeeeee`: too early"));
    logReply("other", at("10:00"), listing("`ddddddd`: not this project"), "blog");
    logReply("r1", at("10:00"), listing("`aaaaaaa`: tests", "left the labels alone"));
    answer(at("10:05"));
    logReply("r2", at("11:00"), listing("`bbbbbbb`: a README line"));
    answer(at("11:05"), "off-instruction");
    logReply("r3", at("12:00"), listing("`ccccccc`: a script"));

    const report = unaskedReport("shop", period, null, now);

    expect(outcomes(report.commits)).toEqual([
      ["aaaaaaa", "kept"],
      ["bbbbbbb", "corrected"],
      ["ccccccc", "waiting"],
    ]);
    expect(report).toMatchObject({
      judged: 2,
      kept: 1,
      withoutCommit: 1,
      keptVerdict: "too-early",
      correctionsVerdict: "too-early",
      corrections: { after: { turns: 2, count: 1 } },
    });
    expect(formatReport(report)).toEqual([
      "shop: proactive since 2026-12-10 09:00 (UTC)",
      "Kept: 1 of 2 unasked commits (50%), 0 reverted, 1 corrected in your next message",
      "Left out: 1 waiting for your next message, 0 no longer on any branch, 1 listed without a commit",
      "Corrected for not doing what you asked, per 100 messages: 0 before (0 in 0), 50 since (1 in 2)",
      "Bar 1, at least 70% kept: too early, 2 of 30 commits",
      "Bar 2, those corrections at most 20% up: too early, there are too few messages or corrections to compare",
      "Rejected:",
      "  2026-12-10 11:00  bbbbbbb  corrected (off-instruction)  `bbbbbbb`: a README line",
      "    you: why did you touch that?",
    ]);
  });

  test("a session that moves between projects gives each its own messages", () => {
    logReply("r1", at("10:00"), "in the shop");
    answer(at("10:05"));
    logReply("r2", at("11:00"), "in the blog", "blog");
    answer(at("11:05"), "off-instruction");
    logReply("r3", at("12:00"), "back in the shop");
    answer(at("12:05"));

    const rateIn = (project: string) =>
      unaskedReport(project, period, null, now).corrections.after;

    expect(rateIn("shop")).toMatchObject({ turns: 2, count: 0 });
    expect(rateIn("blog")).toMatchObject({ turns: 1, count: 1 });
  });

  test("a finished period leaves out what came after it", () => {
    logReply("r1", at("10:00"), listing("`aaaaaaa`: tests"));
    logReply("r2", at("12:00"), listing("`bbbbbbb`: tests"));

    const report = unaskedReport(
      "shop",
      { from: at("09:00"), to: at("11:00") },
      null,
      now
    );

    expect(outcomes(report.commits)).toEqual([["aaaaaaa", "waiting"]]);
    expect(formatReport(report)[0]).toBe(
      "shop: proactive since 2026-12-10 09:00 until 2026-12-10 11:00 (UTC)"
    );
    expect(formatReport(report)[1]).toBe("Kept: no unasked commit is judged yet");
  });

  test("the tables extend with new lines to what a build from bronze gives", () => {
    logReply("r1", at("10:00"), listing("`aaaaaaa`: tests"));
    setSetting("mode.projects.shop", "proactive");
    expect(unaskedWorkSince(new Date(period.from))).toHaveLength(1);
    lastUnaskedPeriod("shop");
    logReply("r2", at("11:00"), listing("`bbbbbbb`: tests", "docs"));
    setSetting("mode.projects.shop", "reactive");

    expect(unaskedWorkSince(new Date(period.from)).map(({ id }) => id)).toEqual([
      "r1:0",
      "r2:0",
      "r2:1",
    ]);
    const checks = [
      ...verifySilver(unaskedWorkTable),
      ...verifySilver(settingKeysTable),
      ...verifySilver(settingValuesTable),
    ];
    expect(checks.length).toBeGreaterThanOrEqual(3);
    expect(checks.filter(({ matches }) => !matches)).toEqual([]);
  });
});
