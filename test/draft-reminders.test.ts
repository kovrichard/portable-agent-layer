import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, eventsSince } from "../src/bronze/events";
import {
  draftReminders,
  lapseUnanswered,
  notePassedOn,
} from "../src/context/draft-reminders";
import { reload } from "../src/core/settings";
import { decideRule, readRules, waitingDrafts } from "../src/opinions/adaptation-rules";
import { scopeOf } from "../src/progress/progress-tree";
import { newRun, type RunKind, writeRun } from "../src/safety/run-mode";
import { draftWaitingSince, earlierRule } from "./lib/rules";
import { freshTestDir } from "./lib/test-home";

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 9, 1, 8);
const day = (n: number, hour = 0) => new Date(START + n * DAY_MS + hour * 3_600_000);

let HOME: string;

function setting(settings: object): void {
  writeFileSync(resolve(HOME, "memory", "pal-settings.json"), JSON.stringify(settings));
  reload();
}

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  mkdirSync(resolve(HOME, "memory"), { recursive: true });
  process.env.PAL_HOME = HOME;
  delete process.env.CLAUDE_CODE_ENTRYPOINT;
  delete process.env.PAL_CHANNEL;
  delete process.env.PAL_CHANNEL_FILE;
  reload();
});

/** The user writes a message; the day counts as one they worked on. */
const works = (n: number, session = `s${n}`) =>
  appendEvent("turn", {}, { ts: day(n).toISOString(), session });

const starts = (n: number, entrypoint: string | null, channel: string | null = null) =>
  appendEvent(
    "session_start",
    { entrypoint },
    { ts: day(n).toISOString(), session: `s${n}`, channel }
  );

const drafted = () => draftWaitingSince(day(0).toISOString());

const shown = () =>
  eventsSince("rule_draft_shown", new Date(0)).map((e) => [e.rule, e.ts.slice(0, 10)]);

/** Every day on which the agent was told to pass the draft on, and did. */
function remindedOn(id: string, days: number[]): number[] {
  return days.filter((n) => {
    works(n);
    const due = draftReminders(day(n, 1)).length > 0;
    if (due) notePassedOn(`A rule waits: pal cli rule approve ${id}`, day(n, 2));
    lapseUnanswered(day(n, 3));

    return due;
  });
}

const daysFrom = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, n) => from + n);

describe("a draft nobody answers", () => {
  test("is passed on at once and after 1, 2 and 4 more days of work, then no more", () => {
    const { id } = drafted();

    expect(remindedOn(id, daysFrom(0, 30))).toEqual([0, 1, 3, 7]);
  });

  test("lapses 8 days of work after it was last passed on", () => {
    const { id } = drafted();
    remindedOn(id, daysFrom(0, 14));
    expect(waitingDrafts().map((r) => r.id)).toEqual([id]);
    remindedOn(id, [15]);

    expect(waitingDrafts()).toEqual([]);
    expect(readRules()[0].status).toBe("lapsed");
    expect(eventsSince("rule_decision", new Date(0))).toMatchObject([
      { rule: id, decision: "lapsed" },
    ]);
  });

  test("lapses as well when no reply ever passed it on", () => {
    drafted();

    for (const n of daysFrom(1, 8)) {
      expect(waitingDrafts()).toHaveLength(1);
      works(n);
      lapseUnanswered(day(n, 1));
    }

    expect(waitingDrafts()).toEqual([]);
  });

  test("waits over days without work, however many", () => {
    const { id } = drafted();
    remindedOn(id, [0]);
    expect(draftReminders(day(60))).toEqual([]);
    lapseUnanswered(day(60));

    expect(waitingDrafts()).toHaveLength(1);
    expect(remindedOn(id, [61])).toEqual([61]);
  });

  test("keeps coming on a due day until a reply names it", () => {
    const { id } = drafted();
    notePassedOn("Done, all green.", day(0));
    expect(draftReminders(day(0))[0]).toContain(id);
    notePassedOn(`pal cli rule approve ${id}`, day(0));
    notePassedOn(`Again: pal cli rule deny ${id}`, day(0, 1));

    expect(draftReminders(day(0, 2))).toEqual([]);
    expect(shown()).toEqual([[id, "2026-10-01"]]);
  });

  test("an answer ends the reminders, and the next draft starts its own", () => {
    const first = drafted();
    notePassedOn(first.id, day(0));
    decideRule(first.id, "denied");
    const second = drafted();

    expect(draftReminders(day(0))).toEqual([expect.stringContaining(second.id)]);
  });

  test("the day turns over at the user's midnight", () => {
    setting({ identity: { principal: { timezone: "Europe/Budapest" } } });
    const { id } = drafted();
    notePassedOn(id, new Date("2026-10-01T20:00:00Z"));
    appendEvent("turn", {}, { ts: "2026-10-01T22:30:00.000Z", session: "night" });

    expect(draftReminders(new Date("2026-10-01T22:31:00Z"))).toHaveLength(1);
  });
});

describe("a reply nobody reads", () => {
  const passedOnBy = (entrypoint: string, channel?: string) => {
    process.env.CLAUDE_CODE_ENTRYPOINT = entrypoint;

    if (channel) process.env.PAL_CHANNEL = channel;
    const { id } = drafted();
    const reminded = draftReminders(day(0)).length;
    notePassedOn(`pal cli rule approve ${id}`, day(0));

    return [reminded, shown().length];
  };

  test.each([
    ["claude -p", "sdk-cli", undefined],
    ["a nightly job that names itself", "sdk-cli", "job:leads"],
    ["an SDK app without a channel", "sdk-ts", undefined],
  ])("in %s is neither asked for nor counted", (_, entrypoint, channel) => {
    expect(passedOnBy(entrypoint, channel)).toEqual([0, 0]);
  });

  test.each([
    ["a terminal", "cli", undefined],
    ["the desktop app", "claude-desktop", undefined],
    ["an SDK app that passes replies on to a channel", "sdk-ts", "discord"],
  ])("is not one in %s", (_, entrypoint, channel) => {
    expect(passedOnBy(entrypoint, channel)).toEqual([1, 1]);
  });

  const during = (kind: RunKind, done = false) => {
    const scope = scopeOf(process.cwd());
    const run = newRun({ kind, scope, until: day(0, 9), now: day(0) });
    writeRun(done ? { ...run, done: true } : run);
    const { id } = drafted();
    notePassedOn(id, day(0, 1));

    return shown().length;
  };

  test("in an unattended run is not counted, until that run is done", () => {
    expect(during("unattended")).toBe(0);
    expect(during("unattended", true)).toBe(1);
  });

  test("is not one in a time box, where the user is there", () => {
    expect(during("timebox")).toBe(1);
  });
});

describe("a day of work", () => {
  const isOneFor = (log: () => void) => {
    const { id } = drafted();
    notePassedOn(id, day(0));
    log();

    return draftReminders(day(5)).length === 1;
  };

  test("is one with a message or a session start of the user", () => {
    expect(isOneFor(() => works(1))).toBe(true);
  });

  test("needs no logged message, as interaction awareness may be off", () => {
    expect(isOneFor(() => starts(1, "cli"))).toBe(true);
  });

  test("is none when only a headless job ran", () => {
    expect(
      isOneFor(() => {
        starts(1, "sdk-cli", "job:leads");
        works(1);
      })
    ).toBe(false);
  });

  test("is none when its stamp is later than now", () => {
    expect(isOneFor(() => works(6))).toBe(false);
  });
});

test("a showing stamped later than now does not silence the reminder", () => {
  const { id } = drafted();
  notePassedOn(id, day(900));

  expect(draftReminders(day(0))).toHaveLength(1);
});

test("nothing is reminded of or lapses while the rules from corrections are off", () => {
  setting({ dynamicContext: { adaptationRules: false } });
  drafted();

  for (const n of daysFrom(1, 9)) works(n);
  lapseUnanswered(day(9, 1));

  expect(draftReminders(day(0))).toEqual([]);
  expect(waitingDrafts()).toHaveLength(1);
});

test("a draft of an earlier PAL is neither reminded of nor lapses", () => {
  earlierRule({ status: "draft" });

  for (const n of daysFrom(1, 99)) works(n);
  lapseUnanswered(day(99, 1));

  expect(draftReminders(day(99))).toEqual([]);
  expect(readRules()[0].status).toBe("set-aside");
});
