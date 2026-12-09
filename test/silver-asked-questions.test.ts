import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { askedQuestionsSince, callIdOf } from "../src/silver/asked-questions";
import { questionCallsSince, questionCallsTable } from "../src/silver/question-calls";
import { verifySilver } from "../src/silver/silver";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const SINCE = new Date("2026-11-01T00:00:00.000Z");
const QUESTION = { question: "Ship?", options: [{ label: "Yes (Recommended)" }] };

function ask(id: string, ts: string, fields: Record<string, unknown>, session = "s1") {
  appendEvent(
    "tool_call",
    { tool: "AskUserQuestion", ...fields },
    {
      id,
      ts,
      session,
      project: "pal",
      content: {
        tool: "AskUserQuestion",
        input: { questions: [QUESTION], answers: { "Ship?": "Yes (Recommended)" } },
      },
    }
  );
}

describe("question calls", () => {
  test("keep only question calls, with only where and how they were asked", () => {
    ask("q1", "2026-11-02T10:00:00.000Z", {
      promptWaitSec: 12.5,
      outcome: "ok",
      inputChars: 99,
    });
    appendEvent(
      "tool_call",
      { tool: "Bash", outcome: "ok" },
      {
        id: "b1",
        ts: "2026-11-02T10:05:00.000Z",
        session: "s1",
      }
    );

    const [call, ...rest] = questionCallsSince(SINCE);

    expect(rest).toEqual([]);
    expect(call).toMatchObject({
      id: "q1",
      session: "s1",
      project: "pal",
      promptWaitSec: 12.5,
    });
    expect(Object.keys(call).sort()).toEqual([
      "id",
      "machine",
      "outcome",
      "project",
      "promptWaitSec",
      "runtime",
      "session",
      "ts",
    ]);
    expect(call.ts).toBe("2026-11-02T10:00:00.000Z");
  });

  test("a call written after a read joins the kept month, which matches a full rebuild; older months stay unread", () => {
    ask("q0", "2026-10-02T10:00:00.000Z", { outcome: "ok" });
    ask("q1", "2026-11-02T10:00:00.000Z", { outcome: "ok" });
    questionCallsSince(SINCE);
    ask("q2", "2026-11-03T10:00:00.000Z", { outcome: "ok" });

    expect(questionCallsSince(SINCE).map((c) => c.id)).toEqual(["q1", "q2"]);
    expect(verifySilver(questionCallsTable)).toEqual([
      { month: "2026-10", matches: true },
      { month: "2026-11", matches: true },
    ]);
  });
});

/** A question whose call event names another tool: its text is a question, its call is not. */
function askWithoutCall(id: string, ts: string) {
  appendEvent(
    "tool_call",
    { tool: "Other" },
    {
      id,
      ts,
      content: {
        tool: "AskUserQuestion",
        input: { questions: [QUESTION], answers: { "Ship?": "Yes (Recommended)" } },
      },
    }
  );
}

describe("asked questions", () => {
  test("each question carries its call's session, project, wait and outcome", () => {
    ask("q1", "2026-11-02T10:00:00.000Z", { promptWaitSec: 12.5, outcome: "ok" });
    ask(
      "q2",
      "2026-11-02T11:00:00.000Z",
      { promptWaitSec: null, outcome: "denied" },
      "s2"
    );

    expect(
      askedQuestionsSince(SINCE).map((q) => [
        q.id,
        q.session,
        q.project,
        q.promptWaitSec,
        q.outcome,
      ])
    ).toEqual([
      ["q1:0", "s1", "pal", 12.5, "ok"],
      ["q2:0", "s2", "pal", null, "denied"],
    ]);
    expect(askedQuestionsSince(SINCE)[0]).toMatchObject({
      runtime: expect.any(String),
      machine: expect.any(String),
    });
  });

  test("a question with no call row has no context", () => {
    askWithoutCall("q1", "2026-11-02T10:00:00.000Z");

    expect(askedQuestionsSince(SINCE)).toMatchObject([
      {
        id: "q1:0",
        session: null,
        project: null,
        runtime: null,
        machine: null,
        promptWaitSec: null,
        outcome: null,
        promptTurn: null,
      },
    ]);
  });

  test("each question points at the user's last prompt in its own session before it", () => {
    const turn = (id: string, ts: string, session: string) =>
      appendEvent("turn", {}, { id, ts, session });
    turn("t-old", "2026-10-31T23:50:00.000Z", "s2");
    turn("t1", "2026-11-02T09:00:00.000Z", "s1");
    turn("t2", "2026-11-02T09:55:00.000Z", "s1");
    turn("other", "2026-11-02T09:59:00.000Z", "s3");
    turn("t3", "2026-11-02T10:30:00.000Z", "s1");
    ask("q1", "2026-11-02T10:00:00.000Z", { outcome: "ok" });
    ask("q2", "2026-11-01T00:05:00.000Z", { outcome: "ok" }, "s2");
    ask("q3", "2026-11-02T10:00:00.000Z", { outcome: "ok" }, "no-turns");
    ask("q4", "2026-11-02T08:00:00.000Z", { outcome: "ok" });
    ask("q5", "2026-11-02T09:55:00.000Z", { outcome: "ok" });
    appendEvent("turn", {}, { id: "t-none", ts: "2026-11-02T09:00:00.000Z" });
    askWithoutCall("q6", "2026-11-02T10:00:00.000Z");

    expect(askedQuestionsSince(SINCE).map((q) => [q.id, q.promptTurn])).toEqual([
      ["q1:0", "t2"],
      ["q2:0", "t-old"],
      ["q3:0", null],
      ["q4:0", null],
      ["q5:0", "t2"],
      ["q6:0", null],
    ]);
  });

  test("each question carries the latest label of its own place in its call", () => {
    ask("q1", "2026-11-02T10:00:00.000Z", { outcome: "ok", toolUseId: "toolu_1" });
    ask("q2", "2026-11-02T11:00:00.000Z", { outcome: "ok", toolUseId: "toolu_2" });
    const label = (toolUseId: string, index: number, value: string, by: string) =>
      appendEvent(
        "answer_labelled",
        { toolUseId, index, label: value, by, source: "answer" },
        { ts: "2026-11-02T12:00:00.000Z" }
      );
    label("toolu_1", 0, "asks-back", "judge");
    label("toolu_1", 0, "new-direction", "judge");
    label("toolu_1", 1, "unrelated", "rule");

    expect(askedQuestionsSince(SINCE).map((q) => [q.id, q.label, q.labelledBy])).toEqual([
      ["q1:0", "new-direction", "judge"],
      ["q2:0", null, null],
    ]);
  });

  test("a question's call id is everything before its place in the call", () => {
    expect(callIdOf("0ea44bf7-514b:3")).toBe("0ea44bf7-514b");
  });
});
