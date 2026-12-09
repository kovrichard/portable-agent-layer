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
    expect(call).not.toHaveProperty("inputChars");
    expect(verifySilver(questionCallsTable)).toEqual([
      { month: "2026-11", matches: true },
    ]);
  });
});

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

    expect(askedQuestionsSince(SINCE).map((q) => [q.id, q.promptTurn])).toEqual([
      ["q1:0", "t2"],
      ["q2:0", "t-old"],
      ["q3:0", null],
    ]);
  });

  test("a question's call id is everything before its place in the call", () => {
    expect(callIdOf("0ea44bf7-514b:3")).toBe("0ea44bf7-514b");
  });
});
