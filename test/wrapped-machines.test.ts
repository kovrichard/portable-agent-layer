import { beforeEach, describe, expect, test } from "bun:test";
import type { LoggedEvent } from "../src/bronze/events";
import { wrappedMachines } from "../src/tools/lib/wrapped/machines";
import { onlyMachine } from "../src/tools/lib/wrapped/year";
import { budapestHome, event, hoursIn, turnsIn } from "./lib/wrapped-events";

beforeEach(() => {
  budapestHome(import.meta.file);
});

const on = (machine: string | undefined, session: string) => ({
  machine: machine as string,
  session,
  ts: "2026-06-01T10:00:00.000Z",
});

const call = (machine: string, session: string, costUsd: number) =>
  event(
    "model_call",
    { entrypoint: "cli", costUsd, billing: "api" },
    { ...on(machine, session), runtime: "opencode" }
  );

const yearIn = (events: LoggedEvent[]) => ({
  events,
  hours: hoursIn(events),
  turns: turnsIn(events),
  questions: [],
});

describe("machines", () => {
  test("each machine with sessions or spend, its spend its own; commits and unnamed events stay out", () => {
    const machines = wrappedMachines(
      yearIn([
        event("turn", {}, on("m-a", "a1")),
        call("m-a", "a1", 1),
        event("turn", {}, on("m-a", "a2")),
        call("m-b", "b1", 4),
        event("commit", {}, on("m-c", "c1")),
        event("turn", {}, on(undefined, "x1")),
      ]),
      (id) => `name-${id}`
    );

    expect(machines).toEqual([
      { name: "name-m-a", sessions: 2, apiEquivalent: 1 },
      { name: "name-m-b", sessions: 1, apiEquivalent: 4 },
    ]);
  });
});

test("a machine known only from its model calls by the hour is still listed", () => {
  const hours = hoursIn([call("m-a", "a1", 2)]);

  expect(wrappedMachines({ events: [], hours }, (id) => id)).toEqual([
    { name: "m-a", sessions: 0, apiEquivalent: 2 },
  ]);
});

describe("one machine's year", () => {
  test("keeps that machine's events, hours and turns, and every commit", () => {
    const year = onlyMachine(
      yearIn([
        event("turn", {}, { ...on("m-a", "a1"), id: "turn-a" }),
        call("m-a", "a1", 1),
        event("turn", {}, { ...on("m-b", "b1"), id: "turn-b" }),
        call("m-b", "b1", 4),
        event("commit", {}, { ...on("m-b", "b1"), id: "commit-b" }),
      ]),
      "m-a"
    );

    expect(year.events.map((e) => e.id)).toContain("commit-b");
    expect(year.events.map((e) => e.id)).not.toContain("turn-b");
    expect(year.hours.map((h) => [h.machine, h.calls])).toEqual([["m-a", 1]]);
    expect(year.turns.map((t) => t.id)).toEqual(["turn-a"]);
  });

  test("keeps every question, since a question names no machine", () => {
    const asked = {
      id: "q:0",
      ts: "2026-03-01T10:00:00.000Z",
      question: "Ship?",
      header: null,
      options: [{ label: "Yes (Recommended)", description: null }],
      recommended: "Yes (Recommended)",
      answer: "Yes (Recommended)",
      picked: [0],
      choice: "recommended" as const,
    };

    expect(onlyMachine({ ...yearIn([]), questions: [asked] }, "m-a").questions).toEqual([
      asked,
    ]);
  });
});
