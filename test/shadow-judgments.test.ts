import { describe, expect, test } from "bun:test";
import {
  entityPrecheckJudgment,
  sessionStatusJudgment,
} from "../src/hooks/lib/shadow-judgments";
import type { inference } from "../src/inference/inference";
import type { JudgeQuestion } from "../src/inference/judgment";

type InferenceRequest = Parameters<typeof inference>[0];

const SESSION_STATUS_QUESTION: JudgeQuestion = {
  type: "choice",
  instructions:
    "A session between a user and an AI assistant: `user_messages` are the user's latest messages, oldest first, and `last_reply` is the start and end of the assistant's last reply. Is the work in progress or completed?",
  criteria: {
    "in-progress":
      "work remains, or the last reply ends with a question or an offer that awaits the user's answer",
    completed: "nothing is left to do and the last reply does not wait for the user",
  },
};

function requestWith(extra: Partial<InferenceRequest> = {}): InferenceRequest {
  return {
    system: "system",
    user: "user",
    caller: "session-intelligence",
    maxTokens: 450,
    timeout: 90000,
    ...extra,
  } as InferenceRequest;
}

describe("sessionStatusJudgment", () => {
  test("builds the session-status request from the two texts and the caller's request", () => {
    const req = requestWith({ caller: "session-intelligence", sessionId: "s" });
    const judgment = sessionStatusJudgment("1. a\n2. b", "end", req);
    expect(judgment.caller).toBe("session-status");
    expect(judgment.state).toEqual({ user_messages: "1. a\n2. b", last_reply: "end" });
    expect(judgment.sessionId).toBe("s");
    expect(judgment.fallback?.request).toBe(req);
  });

  test("empty texts and a request without sessionId give empty state and no sessionId", () => {
    const judgment = sessionStatusJudgment("", "", requestWith());
    expect(judgment.state).toEqual({ user_messages: "", last_reply: "" });
    expect(judgment.sessionId).toBeUndefined();
  });

  test("asks only the status question, for any input", () => {
    const judgment = sessionStatusJudgment("", "", requestWith());
    expect(judgment.questions).toEqual({ status: SESSION_STATUS_QUESTION });
  });
});

describe("sessionStatusAnswers (through the fallback parser)", () => {
  const parse = (output: string) =>
    sessionStatusJudgment("", "", requestWith()).fallback?.parse(output);

  test("an in-progress status gives an in-progress choice", () => {
    expect(parse('{"title":"x","status":"in-progress"}')).toEqual({
      status: { choice: "in-progress" },
    });
  });

  test("a completed status gives a completed choice", () => {
    expect(parse('{"status":"completed"}')).toEqual({ status: { choice: "completed" } });
  });

  test("a status outside the two choices gives no answers", () => {
    expect(parse('{"status":"paused"}')).toBeNull();
  });

  test("output that is not JSON gives no answers", () => {
    expect(parse("not json at all")).toBeNull();
  });

  test("the JSON null gives no answers", () => {
    expect(parse("null")).toBeNull();
  });

  test("JSON without a status gives no answers", () => {
    expect(parse('{"title":"x"}')).toBeNull();
  });
});

describe("entityPrecheckJudgment", () => {
  test("builds the entity-precheck request from the messages and the caller's request", () => {
    const req = requestWith({ tier: "medium", sessionId: "x" });
    const judgment = entityPrecheckJudgment(
      "1. we met Odo Vance from Northwind yesterday",
      req
    );
    expect(judgment.caller).toBe("entity-precheck");
    expect(judgment.state).toEqual({
      messages: "1. we met Odo Vance from Northwind yesterday",
    });
    expect(judgment.sessionId).toBe("x");
  });

  test("empty messages give empty state", () => {
    const judgment = entityPrecheckJudgment("", requestWith({ tier: "medium" }));
    expect(judgment.state).toEqual({ messages: "" });
  });

  test("keeps the caller's request and its medium tier, for any input", () => {
    const req = requestWith({ tier: "medium" });
    const judgment = entityPrecheckJudgment("", req);
    expect(judgment.fallback?.request).toBe(req);
    expect(judgment.fallback?.request.tier).toBe("medium");
  });
});

describe("namesEntityAnswers (through the fallback parser)", () => {
  const parse = (output: string) =>
    entityPrecheckJudgment("", requestWith({ tier: "medium" })).fallback?.parse(output);

  test("an extraction with a person gives a true answer", () => {
    expect(parse('{"entities":[{"kind":"person","name":"Odo Vance"}]}')).toEqual({
      names_entity: { noul: true },
    });
  });

  test("an extraction without entities gives a false answer", () => {
    expect(parse('{"entities":[]}')).toEqual({ names_entity: { noul: false } });
  });

  test("output that is not JSON gives no answers", () => {
    expect(parse("nope")).toBeNull();
  });

  test("JSON without entities gives a false answer", () => {
    expect(parse("{}")).toEqual({ names_entity: { noul: false } });
  });
});
