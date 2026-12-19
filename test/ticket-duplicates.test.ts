import { describe, expect, test } from "bun:test";
import type { Isc } from "../src/progress/isc-line";
import { duplicateTickets } from "../src/progress/ticket-duplicates";

const open = (id: string, text: string, title?: string): Isc => ({
  id,
  text,
  title,
  status: "open",
});

describe("duplicateTickets", () => {
  test("pairs open tickets with the same title, the same text, or mostly the same words", () => {
    const tickets = [
      open("aaaa1111", "one", "Fix the deploy"),
      open("bbbb2222", "two", "fix  the DEPLOY"),
      open("cccc3333", "Ship the docs site, today!"),
      open("dddd4444", "ship the docs site today"),
      open("eeee5555", "cache the team key per epoch on this machine"),
      open("ffff6666", "cache team key per epoch on each machine"),
      open("gggg7777", "something else entirely"),
    ];

    expect(duplicateTickets(tickets)).toEqual([
      { keep: "aaaa1111", drop: "bbbb2222", why: "same title" },
      { keep: "cccc3333", drop: "dddd4444", why: "same text" },
      { keep: "eeee5555", drop: "ffff6666", why: "mostly the same words" },
    ]);
  });

  test("closed tickets are never candidates", () => {
    const closed = {
      ...open("bbbb2222", "x", "Fix the deploy"),
      status: "done" as const,
    };

    expect(duplicateTickets([open("aaaa1111", "x", "Fix the deploy"), closed])).toEqual(
      []
    );
  });
});
