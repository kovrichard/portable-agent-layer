import { describe, expect, test } from "bun:test";
import type { LoggedEvent } from "../src/bronze/events";
import { stretchOf, TURN_BOUNDS, turnLimit } from "../src/context/skill-check-stretch";
import type { SkillUse } from "../src/silver/skill-uses";

const at = (minute: number) =>
  new Date(Date.UTC(2026, 10, 30, 10) + minute * 60_000).toISOString();
const SOON = new Date("2026-11-30T12:00:00.000Z");
const NEXT_WEEK = new Date("2026-12-07T12:00:00.000Z");

const event = (
  id: string,
  type: string,
  minute: number,
  more: Record<string, unknown> = {}
) => ({ id, type, ts: at(minute), session: "s1", ...more }) as unknown as LoggedEvent;

const use: SkillUse = {
  id: "load",
  ts: at(1),
  machine: "desk",
  session: "s1",
  skill: "deploy",
  via: "tool",
  hash: "h",
  agentId: null,
};

const OPENING = [event("ask", "turn", 0), event("load", "tool_call", 1)];
const LOADS = new Map([
  ["load", "deploy"],
  ["other", "notes"],
  ["again", "deploy"],
]);

const stretch = (events: LoggedEvent[], now = SOON) =>
  stretchOf(use, [...OPENING, ...events], LOADS, now);

const ids = (found: ReturnType<typeof stretch>) =>
  found?.events.map(({ event: e, turn }) => `${e.id}@${turn}`);

describe("where a use of a skill ends", () => {
  test("at the next skill, with the request before the load kept apart", () => {
    const found = stretch([
      event("call", "tool_call", 2),
      event("said", "reply", 3),
      event("more", "turn", 4),
      event("other", "tool_call", 5),
      event("after", "tool_call", 6),
    ]);

    expect(found?.ended).toBe("next-skill");
    expect(found?.request?.id).toBe("ask");
    expect(ids(found)).toEqual(["call@0", "said@0", "more@1"]);
  });

  test("at a message that starts a new topic, which is not part of it", () => {
    const found = stretch([
      event("call", "tool_call", 2),
      event("btw", "turn", 3, { reaction: "new-topic" }),
    ]);

    expect(found?.ended).toBe("new-topic");
    expect(ids(found)).toEqual(["call@0"]);
  });

  test("at the bound, however long the session goes on", () => {
    const turns = Array.from({ length: 20 }, (_, i) => event(`t${i}`, "turn", i + 2));
    const found = stretch(turns);

    expect(found?.ended).toBe("turns");
    expect(found?.events.length).toBe(TURN_BOUNDS.max);
  });

  test("when the session has been silent for a day, and not before", () => {
    const calls = [event("call", "tool_call", 2)];

    expect(stretch(calls)).toBeNull();
    expect(stretch(calls, NEXT_WEEK)?.ended).toBe("silence");
    expect(stretch([], NEXT_WEEK)?.events).toEqual([]);
  });

  test("the silence is counted from the last thing that happened", () => {
    const hour = 60;
    const calls = [0, 20, 30].map((h) => event(`call${h}`, "tool_call", h * hour + 2));
    const dayAfterTheSecond = new Date(at(45 * hour));

    expect(stretch(calls.slice(0, 2), dayAfterTheSecond)?.ended).toBe("silence");
    expect(stretch(calls, dayAfterTheSecond)).toBeNull();
  });

  test("a slash command's own message is the request, not part of what followed", () => {
    const slash: SkillUse = { ...use, id: "ask", ts: at(0), via: "slash" };
    const session = [event("ask", "turn", 0), event("call", "tool_call", 2)];
    const found = stretchOf(slash, session, new Map([["ask", "deploy"]]), NEXT_WEEK);

    expect(found?.request?.id).toBe("ask");
    expect(ids(found)).toEqual(["call@0"]);
  });
});

describe("skills loaded one after the other", () => {
  const OTHER: SkillUse = { ...use, id: "other", ts: at(2), skill: "notes" };
  const other = event("other", "tool_call", 2);
  const call = event("call", "tool_call", 3);

  test("without work between them share what follows, whichever came first", () => {
    const session = [...OPENING, other, call];
    const first = stretchOf(use, session, LOADS, NEXT_WEEK);
    const second = stretchOf(OTHER, session, LOADS, NEXT_WEEK);

    expect(ids(first)).toEqual(["other@0", "call@0"]);
    expect(ids(second)).toEqual(["call@0"]);
    expect([first?.together, second?.together]).toEqual([["notes"], ["deploy"]]);
    expect([first?.worked, second?.worked]).toEqual([true, true]);
  });

  test("with only a message between them still share it: a message is no work", () => {
    const session = [...OPENING, event("said", "turn", 1.5), other, call];

    expect(ids(stretchOf(use, session, LOADS, NEXT_WEEK))).toEqual([
      "said@1",
      "other@1",
      "call@1",
    ]);
    expect(stretch([event("said", "turn", 2)], NEXT_WEEK)?.worked).toBe(false);
  });

  test("with work between them do not", () => {
    const session = [...OPENING, event("work", "reply", 1.5), other, call];
    const first = stretchOf(use, session, LOADS, NEXT_WEEK);
    const second = stretchOf(OTHER, session, LOADS, NEXT_WEEK);

    expect([first?.ended, first?.together]).toEqual(["next-skill", []]);
    expect(second?.together).toEqual([]);
  });

  test("for a new topic do not, and the first is left without work", () => {
    const topic = event("topic", "turn", 1.5, { reaction: "new-topic" });
    const session = [...OPENING, topic, other, call];
    const first = stretchOf(use, session, LOADS, NEXT_WEEK);

    expect([first?.ended, first?.worked]).toEqual(["new-topic", false]);
    expect(stretchOf(OTHER, session, LOADS, NEXT_WEEK)?.together).toEqual([]);
  });

  test("the same skill again is its next use, even without work", () => {
    const found = stretch([event("again", "tool_call", 2), call]);

    expect([found?.ended, found?.worked]).toEqual(["next-skill", false]);
    expect(found?.together).toEqual([]);
  });
});

describe("how many messages belong to a use", () => {
  const uses = (sign: number, count: number) => new Array<number>(count).fill(sign);

  test("is never more than the model can be shown", () => {
    expect(TURN_BOUNDS).toEqual({ min: 2, unknown: 5, max: 10 });
  });

  test("is the safe default until enough uses are known", () => {
    expect(turnLimit(uses(1, 9))).toBe(TURN_BOUNDS.unknown);
    expect(turnLimit([])).toBe(TURN_BOUNDS.unknown);
  });

  test("is one more than nine in ten uses needed, within its bounds", () => {
    expect(turnLimit([...uses(0, 17), ...uses(3, 2), 11])).toBe(4);
    expect(turnLimit(uses(0, 20))).toBe(TURN_BOUNDS.min);
    expect(turnLimit(uses(12, 20))).toBe(TURN_BOUNDS.max);
  });

  test("is the same whatever order the uses came in, and known from ten on", () => {
    expect(turnLimit([11, ...uses(3, 2), ...uses(0, 17)])).toBe(4);
    expect(turnLimit(uses(1, 10))).toBe(2);
  });
});
