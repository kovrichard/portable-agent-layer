import { beforeEach, describe, expect, test } from "bun:test";
import { allEventsSince } from "../src/bronze/events";
import { scopeOf } from "../src/progress/progress-tree";
import { endedLine, ROUND_COMMAND } from "../src/safety/minimum-prompt";
import { MAX_READER_CHECKS } from "../src/safety/minimum-targets";
import { newRun, type Run, readRun, writeRun } from "../src/safety/run-mode";
import {
  MAX_STOP_BLOCKS,
  minimumStopGate,
  runModePromptLine,
  runModeRecall,
  runModeRefusal,
} from "../src/safety/run-mode-gate";
import { freshTestDir } from "./lib/test-home";

const CWD = "/work/past-floor";
const NOW = new Date("2026-10-31T16:00:00Z");
const BEFORE = new Date("2026-10-31T16:10:00Z");
const UNTIL = new Date("2026-10-31T16:30:00Z");
const PAST_FLOOR = new Date("2026-10-31T16:40:00Z");
const LATEST_END = new Date("2026-10-31T17:00:00Z");

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

const scored = (score: number) => ({
  at: BEFORE.toISOString(),
  scores: `clarity: ${score}/10`,
  weakest: "the intro",
  did: "d",
});

const read = (own: number, reader: number) => ({
  ...scored(own),
  reader: { scores: `clarity: ${reader}/10`, findings: `clarity ${reader}/10, vague` },
});

function start(extra: Partial<Run> = {}): void {
  writeRun({
    ...newRun({
      kind: "minimum",
      scope: scopeOf(CWD),
      until: UNTIL,
      now: NOW,
      goal: "a sharp brief",
      bar: ["clarity: 9/10, reread"],
      latestEnd: LATEST_END,
    }),
    rounds: [scored(6)],
    ...extra,
  });
}

const stored = () => readRun(scopeOf(CWD), PAST_FLOOR) as Run;
const logRound = (score: number) =>
  writeRun({ ...stored(), rounds: [...(stored().rounds ?? []), scored(score)] });
const stop = (at = PAST_FLOOR, reply = "Done.") => minimumStopGate(CWD, reply, at);
const end = (command: string, at = PAST_FLOOR) =>
  runModeRefusal({ tool: "Bash", command }, CWD, at);

describe("a stop past the floor with a target missed", () => {
  test("is sent back with what is missed, until when, and the honest way out", () => {
    start();
    expect(stop()).toBe(
      [
        "Minimum run: the floor passed at 16:30, but clarity is at 6/10 (target 9/10). Go on until every target is reached, until 17:00 at the latest.",
        "Goal: a sharp brief",
        "Bar:",
        "  - clarity: 9/10, reread",
        "Last round scores: clarity: 6/10",
        "Weakest point: the intro",
        'Next pass, lens "critic": Hand the work to a subagent with no context of this conversation. Give it the goal and the bar only, and ask it to score each dimension and name the weakest part. Fix what it finds.',
        "Then fix the weakest part you find, and score honestly: a score that only rises is not a check.",
        `When the pass is done, log it: \`${ROUND_COMMAND}\``,
        'When no pass you can do would raise a missed score, or only the user can unblock it, run `pal cli minimum end --why "<why>"` and say why in your summary. Never raise a score to get out.',
      ].join("\n")
    );
    expect(allEventsSince(NOW).filter((e) => e.type === "minimum_run")).toMatchObject([
      { change: "blocked", lens: "critic", minutesLeft: 0, missed: 1 },
    ]);
  });

  test("without a new round is asked for one", () => {
    start();
    stop();
    expect(stop()?.split("\n")).toEqual([
      expect.stringContaining("the floor passed at 16:30"),
      "You stopped without logging a round. Do one pass on the weakest part, check it against the bar, then log it.",
      "Goal: a sharp brief",
      expect.stringContaining(ROUND_COMMAND),
      expect.stringContaining("Never raise a score to get out."),
    ]);
  });

  test("whose own round reaches the target is sent to a fresh reader first", () => {
    start();
    stop();
    logRound(9);
    expect(stop()).toStartWith(
      "Minimum run: the floor passed at 16:30 and your scores say every target is reached, but nobody else has looked. Do a final check against the bar and log it"
    );
    expect(end("pal cli minimum end")).toContain("no fresh reader has scored the work");
    expect(end('pal cli minimum end --why "w"')).toBeNull();
    expect(end("bun test")).toBeNull();
  });

  test("goes by the reader's scores, which it is given with what the reader found", () => {
    start({ rounds: [read(9, 6)] });
    expect(stop()).toContain("but clarity is at 6/10 (target 9/10). Go on");
    expect(stop(PAST_FLOOR)).toContain("You stopped without logging a round");
    start({ rounds: [read(9, 6)] });
    expect(stop()).toContain("\nA fresh reader found: clarity 6/10, vague\n");
  });

  test("whose work the reader passes is told to summarise, then let through", () => {
    start({ rounds: [read(9, 9)] });
    expect(stop()).toBe(
      "Minimum run: the floor is reached, and a fresh reader's scores reach every target (clarity: 9/10). Log no further round; summarise for the user: the goal, the final scores per bar dimension, what changed across the rounds, and what is still weakest. Give the reader's scores next to your own."
    );
    expect(stop()).toBeNull();
    expect(end("pal cli minimum end")).toBeNull();
  });

  test.each([
    ["the checks are used up", { readerChecks: MAX_READER_CHECKS }, "still weakest."],
    [
      "no reader can score it",
      { readerOff: "no route" },
      "No fresh reader scored the work (no route), so say that the scores are your own.",
    ],
  ])("goes by its own scores once %s", (_, extra, ending) => {
    start({ rounds: [scored(9)], ...extra });
    expect(stop()).toEndWith(ending);
    logRound(7);
    expect(stop()).toContain("clarity is at 7/10 (target 9/10)");
    logRound(9);
    expect(stop()).toBeNull();
  });

  test("at the latest end wraps up and says what was missed", () => {
    start();
    expect(stop(LATEST_END)).toEndWith(
      "and what is still weakest. It ends with a target missed, so say that too: clarity is at 6/10 (target 9/10)."
    );
    expect(stop(LATEST_END)).toBeNull();
  });

  test("is released by the safety cap, without claiming the floor was not reached", () => {
    start({ stopBlocks: MAX_STOP_BLOCKS - 1 });
    expect(stop()).not.toContain("the floor was not reached");
    expect(stop()).toContain("the floor is reached");
    expect(stop()).toBeNull();
    expect(end("pal cli minimum end")).toBeNull();
  });
});

describe("before the floor, and in a run that may not pass it", () => {
  test("a stop before the floor reads as it always did", () => {
    start();
    expect(stop(BEFORE)).toStartWith("Minimum run: 20 min left before the floor.");
    expect(stop(BEFORE)).toEndWith(
      "Only the user ends a minimum run early; do not ask, decide and keep going."
    );
  });

  test("the command's end line names the floor, and a miss only when it counted", () => {
    const run = (extra: Partial<Run>) => {
      start(extra);

      return stored();
    };
    const after = "Ended the minimum run; its floor was 16:30.";
    expect(endedLine(run({ latestEnd: undefined }), false)).toBe(after);
    expect(endedLine(run({ rounds: [scored(9)] }), false)).toBe(after);
    expect(endedLine(run({}), false)).toBe(
      `${after} Targets missed: clarity is at 6/10 (target 9/10).`
    );
  });

  test("a run started without a latest end stops at its floor, target missed or not", () => {
    start({ latestEnd: undefined });
    expect(stop()).toEndWith("and what is still weakest.");
    expect(stop()).toBeNull();
    expect(end("pal cli minimum end")).toBeNull();
  });
});

describe("ways out past the floor", () => {
  test("the agent's own end needs a reason while a target is missed", () => {
    start();
    expect(end("pal cli minimum end")).toBe(
      'Minimum run: clarity is at 6/10 (target 9/10), so it goes on until 17:00 at the latest. Do the next pass. When no pass you can do would raise a missed score, end it with the reason: `pal cli minimum end --why "<why>"`.'
    );
    expect(end('pal cli minimum end --why "needs real users"')).toBeNull();
    expect(end("pal cli minimum end --whyever")).not.toBeNull();
  });

  test("a reason does not open the way out before the floor", () => {
    start();
    expect(end('pal cli minimum end --why "bored"', BEFORE)).toContain("Only the user");
  });

  test("it needs none once the targets are reached or the latest end is there", () => {
    start();
    expect(end("pal cli minimum end", LATEST_END)).toBeNull();
    start({ rounds: [read(9, 9)] });
    expect(end("pal cli minimum end")).toBeNull();
  });

  test("questions are refused with the way to ask one; other tools run", () => {
    start();
    expect(runModeRefusal({ tool: "AskUserQuestion" }, CWD, PAST_FLOOR)).toBe(
      'Minimum run: no questions while it is on. Pick the sensible default and note it in the next round\'s --did. When only the user can unblock a missed target, end the run with `pal cli minimum end --why "<why>"`, then ask.'
    );
    expect(runModeRefusal({ tool: "Agent" }, CWD, PAST_FLOOR)).toBeNull();
    expect(end("bun test")).toBeNull();
  });

  test("a message from the user ends it, which the agent is told and the log keeps", () => {
    start();
    expect(runModePromptLine(CWD, PAST_FLOOR)).toBe(
      "<system-reminder>The user wrote after the floor, so the minimum run is over. Ended the minimum run; its floor was 16:30. Targets missed: clarity is at 6/10 (target 9/10). Answer them, and go on with the work only if they ask.</system-reminder>"
    );
    expect(stop()).toBeNull();
    expect(allEventsSince(NOW).filter((e) => e.type === "minimum_run")).toMatchObject([
      { change: "ended", early: false, missed: 1 },
    ]);
  });

  test("a message after a run that was not going on is only a message", () => {
    start({ rounds: [scored(9)] });
    expect(runModePromptLine(CWD, PAST_FLOOR)).toBeNull();
    start();
    expect(runModePromptLine(CWD, LATEST_END)).toBeNull();
    expect(stop(LATEST_END)).toBeNull();
  });
});

test("the run's own text says until when it may go on, also after a compaction", () => {
  const rule =
    "After the floor it goes on while a score is under its target, until 17:00 at the latest.";
  start();
  expect(runModeRecall(CWD, PAST_FLOOR)?.orders).toContain(rule);
  start({ latestEnd: undefined });
  expect(runModeRecall(CWD, PAST_FLOOR)?.orders).not.toContain("After the floor");
});
