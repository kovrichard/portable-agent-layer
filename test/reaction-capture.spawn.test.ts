import { beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { captureReaction } from "../src/hooks/handlers/reaction";
import { readTurns, type Turn } from "../src/opinions/adaptation-turns";
import { eventsOf, modelHome } from "./lib/shadow-judgments";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

let home: string;

beforeEach(() => {
  home = modelHome(import.meta.file, '{"reaction":"praised","issue":""}');
  mkdirSync(resolve(home, "state"), { recursive: true });
  writeFileSync(
    resolve(home, "state", "last-responses.json"),
    JSON.stringify({ s1: { response: "All tests pass." } })
  );
});

async function firstLabelledTurn(): Promise<Turn> {
  for (;;) {
    const [turn] = readTurns();
    if (turn) return turn;
    await Bun.sleep(50);
  }
}

function expectNoRating(): void {
  expect(eventsOf(home, "rating")).toEqual([]);
  expect(existsSync(resolve(home, "records", "ratings"))).toBe(false);
}

test.each([
  ["a number with praise", "8 - great work"],
  ["a list number", "1. yes, do it"],
  ["plain praise", "nice work"],
])("%s is labelled like any other message and gets no rating", async (_, message) => {
  captureReaction(message, "s1");

  expect(await firstLabelledTurn()).toMatchObject({
    session: "s1",
    message,
    replyEnd: "All tests pass.",
    reaction: "praised",
  });
  expectNoRating();
});

test("a bare number gets no rating", () => {
  captureReaction("7", "s1");

  expectNoRating();
});
