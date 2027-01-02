import { describe, expect, test } from "bun:test";
import { entityPrecheckJudgment } from "../src/hooks/lib/shadow-judgments";
import type { inference } from "../src/inference/inference";

type InferenceRequest = Parameters<typeof inference>[0];

function requestWith(extra: Partial<InferenceRequest> = {}): InferenceRequest {
  return {
    system: "system",
    user: "user",
    caller: "entity-extraction",
    maxTokens: 450,
    timeout: 90000,
    ...extra,
  } as InferenceRequest;
}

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
