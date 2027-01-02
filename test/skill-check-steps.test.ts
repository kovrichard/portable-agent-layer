import { describe, expect, test } from "bun:test";
import type { LoggedEvent } from "../src/bronze/events";
import {
  contentOf,
  isTooShort,
  placeOf,
  quotedText,
  stepsOf,
} from "../src/context/skill-check-steps";

const event = (type: string, more: Record<string, unknown> = {}) =>
  ({ id: "e1", ts: "2026-11-30T10:00:00.000Z", type, ...more }) as unknown as LoggedEvent;

describe("where a quote stands", () => {
  const found = (part: string, text: string) => {
    const place = placeOf(part, text);

    return place && text.slice(place.at, place.at + place.length);
  };

  test("is found across marks, case and line breaks, and read back as written", () => {
    const text = "1. Build.\n2. Run `pal cli\n   pages push` twice.";

    expect(found("run pal cli pages push", text)).toBe("Run `pal cli\n   pages push");
    expect(found("“Run 'pal cli pages push'”", text)).toBe("Run `pal cli\n   pages push");
  });

  test("is nowhere when the words are not there, or are none", () => {
    expect(placeOf("run pal cli pages pull", "Run `pal cli pages push`")).toBeNull();
    expect(placeOf(" `` ", "anything")).toBeNull();
  });

  test("is not where the same letters make other words", () => {
    expect(placeOf("the go-to fix is no where", "the go-to fix is nowhere")).toBeNull();
    expect(found("fix  is\n\nhere", "the fix is  here")).toBe("fix is  here");
  });

  test("proves something from ten characters on, spaces around them not counted", () => {
    expect(["push pages", "push page", "  push page  "].map(isTooShort)).toEqual([
      false,
      true,
      true,
    ]);
  });
});

describe("a call without a shell command", () => {
  const call = event("tool_call", { tool: "Read", outcome: "ok" });
  const inputOf = (input: unknown) =>
    stepsOf(call, 0, { type: "tool_call", input }).map((step) => contentOf(step));

  test("is told by its arguments, and by none when it had none", () => {
    expect(inputOf({ file_path: "a.md" })).toEqual(['{"file_path":"a.md"}']);
    expect([inputOf(null), inputOf(undefined)]).toEqual([["{}"], ["{}"]]);
  });

  test("is no step at all once its text is gone", () => {
    expect(stepsOf(call, 0, undefined)).toEqual([]);
  });
});

describe("a quote read again from its event", () => {
  const text = {
    type: "reply",
    narration: ["First I look.", "Then I push."],
    reply: "It is online.",
  };

  test("comes from the piece of the reply it stood in", () => {
    const [narration, reply] = stepsOf(event("reply"), 1, text);
    const quoted = (piece: number | undefined, at: number, length: number) =>
      quotedText({ piece, at, length }, text);

    expect([narration.source?.piece, reply.source?.piece]).toEqual([0, 1]);
    expect(quoted(narration.source?.piece, 14, 12)).toBe("Then I push.");
    expect(quoted(reply.source?.piece, 6, 6)).toBe("online");
  });

  test("keeps its piece when the reply narrated nothing", () => {
    const [only, ...more] = stepsOf(event("reply"), 0, { type: "reply", reply: "Done." });

    expect([only.source?.piece, more]).toEqual([1, []]);
  });

  test("stands at the same place in a failed call and in its stored text", () => {
    const call = {
      type: "tool_call",
      input: { command: "orchard push" },
      reason: "no such command",
    };
    const [step] = stepsOf(
      event("tool_call", { tool: "Bash", outcome: "failed" }),
      0,
      call
    );

    expect(step).toMatchObject({ input: "orchard push", failure: "no such command" });
    expect(quotedText({ at: 15, length: 15 }, call)).toBe("no such command");
  });

  test("is gone with the event's text", () => {
    expect(quotedText({ piece: 0, at: 0, length: 5 }, undefined)).toBeNull();
  });
});
