import { describe, expect, test } from "bun:test";
import type { LoggedEvent } from "../src/bronze/events";
import { stretchOf, TURN_BOUNDS, turnLimit } from "../src/context/skill-check-stretch";
import type { SkillUse } from "../src/silver/skill-uses";

const at = (minute: number) => new Date(Date.UTC(2026, 10, 30, 10, minute)).toISOString();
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
const LOADS = new Set(["load", "other"]);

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

  test("a slash command's own message is the request, not part of what followed", () => {
    const slash: SkillUse = { ...use, id: "ask", ts: at(0), via: "slash" };
    const session = [event("ask", "turn", 0), event("call", "tool_call", 2)];
    const found = stretchOf(slash, session, new Set(["ask"]), NEXT_WEEK);

    expect(found?.request?.id).toBe("ask");
    expect(ids(found)).toEqual(["call@0"]);
  });
});

describe("how many messages belong to a use", () => {
  const uses = (sign: number, count: number) => new Array<number>(count).fill(sign);

  test("is the safe default until enough uses are known", () => {
    expect(turnLimit(uses(1, 9))).toBe(TURN_BOUNDS.unknown);
    expect(turnLimit([])).toBe(TURN_BOUNDS.unknown);
  });

  test("is one more than nine in ten uses needed, within its bounds", () => {
    expect(turnLimit([...uses(0, 17), ...uses(3, 2), 11])).toBe(4);
    expect(turnLimit(uses(0, 20))).toBe(TURN_BOUNDS.min);
    expect(turnLimit(uses(12, 20))).toBe(TURN_BOUNDS.max);
  });
});
