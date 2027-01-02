import { beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { contentFor } from "../src/bronze/evidence";
import { reload } from "../src/core/settings";
import { observeTurn, recordReply, type TurnEvent } from "../src/opinions/interaction";
import {
  DEFAULT_BASELINE,
  type MoodTurn,
  readMood,
} from "../src/opinions/interaction-mood";
import { REACTION_RULES } from "../src/opinions/interaction-reaction";
import { freshTestDir } from "./lib/test-home";

let TEST_HOME: string;
const T0 = new Date("2026-09-10T10:00:00Z");

function at(sec: number): Date {
  return new Date(T0.getTime() + sec * 1000);
}

function eventsDir(): string {
  return resolve(TEST_HOME, "records", "bronze", "events");
}

function loggedEvents(): TurnEvent[] {
  return readFileSync(resolve(eventsDir(), "2026-09.jsonl"), "utf-8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l))
    .filter((e) => e.type === "turn");
}

function lastEvent(): TurnEvent {
  return loggedEvents().at(-1) as TurnEvent;
}

function setSettings(data: Record<string, unknown>) {
  writeFileSync(resolve(TEST_HOME, "memory", "pal-settings.json"), JSON.stringify(data));
  reload();
}

function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
}

beforeEach(() => {
  TEST_HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = TEST_HOME;
  process.env.PAL_AGENT = "claude";
  delete process.env.PAL_CHANNEL;
  delete process.env.PAL_CHANNEL_FILE;
  mkdirSync(resolve(TEST_HOME, "memory"), { recursive: true });
  setSettings({});
});

describe("measuring a turn", () => {
  test("logs the turn's features, never its text", () => {
    observeTurn("please rotate the staging credentials", "s1", T0, "mobile");

    const raw = readFileSync(resolve(eventsDir(), "2026-09.jsonl"), "utf-8");
    expect(raw).not.toContain("credentials");
    expect(lastEvent()).toMatchObject({ session: "s1", words: 5, channel: "mobile" });
    const content = resolve(
      TEST_HOME,
      "records",
      "bronze",
      "event-text",
      "2026-09.jsonl"
    );
    expect(readFileSync(content, "utf-8")).toContain(
      "please rotate the staging credentials"
    );
  });

  test("a queued message keeps its own channel though a later message wrote the channel file first", () => {
    const sha = (text: string) => createHash("sha256").update(text).digest("hex");
    const file = resolve(TEST_HOME, "channel.jsonl");
    process.env.PAL_CHANNEL_FILE = file;
    const lines = [
      {
        sha256: sha("[Sent from Discord mobile]\nalso check the logs"),
        channel: "discord-mobile",
      },
      { sha256: sha("[Voice channel.]\nand the tests"), channel: "discord-voice" },
    ];
    writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n"));
    observeTurn("[Sent from Discord mobile]\nalso check the logs", "s1", T0);
    observeTurn("[Voice channel.]\nand the tests", "s1", at(1));
    observeTurn("a message the bot never wrote", "s1", at(2));
    expect(loggedEvents().map((e) => e.channel)).toEqual([
      "discord-mobile",
      "discord-voice",
      "discord-voice",
    ]);
  });

  test("a turn records its language, pastes, images and slash command", () => {
    observeTurn(
      'what is the state of this? <pasted_content id="p">log line</pasted_content id="p"> [Image #1]',
      "s1",
      T0
    );
    expect(lastEvent()).toMatchObject({
      language: "en",
      pastedChars: 8,
      images: 1,
      command: null,
    });
  });

  test("a reply is logged as its own event with its closing line and time since the prompt", () => {
    observeTurn("first question here", "s1", T0);
    recordReply("s1", "the long part\n\n🗣️ Jarvis: the answer?", at(42));
    recordReply("s1", "══════ PAL | NATIVE ══════\nno closing line", at(50));
    const [reply, without] = readFileSync(resolve(eventsDir(), "2026-09.jsonl"), "utf-8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l))
      .filter((e) => e.type === "reply");
    expect(reply).toMatchObject({
      session: "s1",
      closingLine: true,
      latencySec: 42,
      asked: true,
      words: 7,
    });
    expect(JSON.stringify(reply)).not.toContain("the answer");
    expect(without.closingLine).toBe(false);
    expect(without).not.toHaveProperty("mode");
  });

  test("the session tracks are replaced in one step, so a reader never sees half a file", () => {
    const tracks = resolve(TEST_HOME, "state", "interaction-sessions.json");
    observeTurn("first question here", "s1", T0);
    recordReply("s1", "an answer", at(10));
    const before = statSync(tracks).ino;

    recordReply("s1", "a second answer", at(20));

    expect(statSync(tracks).ino).not.toBe(before);
    expect(readdirSync(resolve(TEST_HOME, "state"))).not.toContainEqual(
      expect.stringContaining(".tmp")
    );
  });

  test("a reply names the id of the turn it answered", () => {
    observeTurn("first question here", "s1", T0);
    recordReply("s1", "an answer", at(10));
    const events = readFileSync(resolve(eventsDir(), "2026-09.jsonl"), "utf-8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    const turn = events.find((e) => e.type === "turn");
    const reply = events.find((e) => e.type === "reply");
    expect(reply.turn).toBe(turn.id);
  });

  test("the gap runs from the reply that answered the previous prompt", () => {
    observeTurn("first question here", "s1", T0);
    recordReply("s1", "an answer", at(30));
    observeTurn("next one", "s1", at(50));

    expect(lastEvent()).toMatchObject({ gapSec: 20, interrupted: false });
  });

  test("a message sent before the reply arrived is an interrupt, with no gap", () => {
    observeTurn("first", "s1", T0);
    recordReply("s1", "an earlier answer", at(10));
    observeTurn("do the thing", "s1", at(20));
    observeTurn("wait, stop", "s1", at(25));

    expect(lastEvent()).toMatchObject({ gapSec: null, interrupted: true });
  });

  test("a long reply answered faster than it can be read was skimmed", () => {
    observeTurn("explain it", "s1", T0);
    recordReply("s1", words(400), at(10));
    observeTurn("ok go", "s1", at(20));
    expect(lastEvent().skimmed).toBe(true);

    recordReply("s1", words(400), at(30));
    observeTurn("ok go", "s1", at(230));
    expect(lastEvent().skimmed).toBe(false);
  });

  test("logs how the message received the reply, and nothing when no reply came", () => {
    observeTurn("fix the flaky upload test", "s1", T0);
    recordReply(
      "s1",
      "Moved the retry into the queue worker; the upload test passes.",
      at(30)
    );
    observeTurn("great, merge it", "s1", at(40));
    expect(lastEvent().reaction).toBe("approved");

    observeTurn("and the docs?", "s1", at(45));
    expect(lastEvent().reaction).toBeNull();
  });

  test("a reaction is logged with the version of the rules that read it", () => {
    observeTurn("fix the flaky upload test", "s1", T0);
    recordReply("s1", "Done.", at(30));
    observeTurn("sure", "s1", at(40));

    expect(lastEvent()).toMatchObject({ reaction: "go-ahead", reactionRules: 2 });
  });

  test("a gap over twenty minutes is a break", () => {
    observeTurn("start", "s1", T0);
    recordReply("s1", "done", at(10));
    observeTurn("back again", "s1", at(10 + 3 * 3600));

    expect(lastEvent().afterBreak).toBe(true);
  });

  test("a correction opens with no, not with no problem", () => {
    observeTurn("no, the other file", "s1", T0);
    expect(lastEvent().corrected).toBe(true);
    observeTurn("no problem, go on", "s1", at(5));
    expect(lastEvent().corrected).toBe(false);
  });

  test("asking the same thing again is a repeat", () => {
    observeTurn("rename the billing column in the invoices table", "s1", T0);
    recordReply("s1", "done", at(10));
    observeTurn("rename the billing column in the invoices table please", "s1", at(20));

    expect(lastEvent().repeated).toBe(true);
  });

  test("injected reminders and task notifications are not turns", () => {
    observeTurn("<task-notification>done</task-notification>", "s1", T0);
    observeTurn("<ide_selection>const x = 1;</ide_selection>real words", "s1", T0);

    expect(loggedEvents()).toHaveLength(1);
    expect(lastEvent().words).toBe(2);
  });

  test("a subagent handing back its report is not a user turn", () => {
    observeTurn(
      'Another Claude session sent a message:\n<agent-message from="a1">[Subagent hand-back] report</agent-message>',
      "s1",
      T0
    );
    observeTurn("real words", "s1", T0);

    expect(loggedEvents()).toHaveLength(1);
  });

  test("a hand-back delivered as a bare agent message is not a user turn either", () => {
    observeTurn(
      '<agent-message from="a1">\n[Subagent hand-back] report\n</agent-message>',
      "s1",
      T0
    );
    observeTurn("real words", "s1", T0);

    expect(loggedEvents()).toHaveLength(1);
  });

  test("records nothing when switched off", () => {
    setSettings({ dynamicContext: { interactionAwareness: false } });
    observeTurn("hello there", "s1", T0);
    recordReply("s1", "Hi.", at(5));

    expect(existsSync(eventsDir())).toBe(false);
  });
});

/** Observes the turn and returns the hint stored with its text, or null. */
function hintOn(prompt: string, session: string, now: Date) {
  observeTurn(prompt, session, now);
  const { id } = lastEvent() as TurnEvent & { id: string };

  return contentFor(id)?.hint ?? null;
}

function fastShortTurn(session: string, i: number) {
  recordReply(session, "short answer", at(i * 30));

  return hintOn("yes pls", session, at(i * 30 + 10));
}

describe("the hint kept from the agent", () => {
  test("is logged when the picture changes and is null while it holds", () => {
    expect(hintOn("start", "s1", T0)).toBeNull();
    const hints = [1, 2, 3, 4].map((i) => fastShortTurn("s1", i));

    expect(hints).toEqual([
      null,
      "<system-reminder>Interaction, measured over this sitting: the user is writing short messages (median 2 words, usually 30). Adapt how you reply to this.</system-reminder>",
      "<system-reminder>Interaction, measured over this sitting: the user is replying fast (median 10s after your reply, usually 2m); writing short messages (median 2 words, usually 30). Adapt how you reply to this.</system-reminder>",
      null,
    ]);
  });

  test("leaves the mood measured, and the turn says a hint was due but not given", () => {
    observeTurn("start", "s1", T0);

    for (const i of [1, 2, 3, 4]) fastShortTurn("s1", i);

    expect(loggedEvents().map((e) => [e.mood, e.hinted, e.wouldHint])).toEqual([
      ["", false, false],
      ["", false, false],
      ["short", false, true],
      ["fast,short", false, true],
      ["fast,short", false, false],
    ]);
  });

  test("is never handed to the caller", () => {
    observeTurn("start", "s1", T0);
    const returned = [1, 2, 3].map((i) => {
      recordReply("s1", "short answer", at(i * 30));

      return observeTurn("yes pls", "s1", at(i * 30 + 10)) as unknown;
    });

    expect(returned).toEqual([undefined, undefined, undefined]);
  });

  test("says once when the pattern is back to usual", () => {
    observeTurn("start", "s1", T0);

    for (const i of [1, 2, 3]) fastShortTurn("s1", i);
    recordReply("s1", "short answer", at(200));
    const back = hintOn(words(40), "s1", at(200 + 3 * 3600));

    expect(back).toContain("back to their usual pattern");
  });

  test("judges against the user's own normal, not a fixed one", () => {
    const terseHistory = Array.from({ length: 25 }, () =>
      JSON.stringify({ session: "old", words: 2, gapSec: 15, afterBreak: false })
    );
    seedHistory(terseHistory);

    observeTurn("start", "s1", T0);
    const hints = [1, 2, 3, 4].map((i) => fastShortTurn("s1", i));

    expect(hints).toEqual([null, null, null, null]);
  });

  test("the user's normal counts history already in the event stream", () => {
    const terseHistory = Array.from({ length: 25 }, () =>
      JSON.stringify({ session: "old", words: 2, gapSec: 15, afterBreak: false })
    );
    seedStreamedHistory(terseHistory);

    observeTurn("start", "s1", T0);
    const hints = [1, 2, 3, 4].map((i) => fastShortTurn("s1", i));

    expect(hints).toEqual([null, null, null, null]);
  });
});

function pastTurn(replyWords: number, reaction: string | null = null): string {
  return JSON.stringify({
    session: "old",
    words: 30,
    gapSec: 120,
    afterBreak: false,
    reply: { words: replyWords, listItems: 0, headings: 0, asked: false },
    reaction,
    ...(reaction && { reactionRules: REACTION_RULES }),
  });
}

function legacyTurnsDir(): string {
  return resolve(TEST_HOME, "memory", "signals", "interaction");
}

function seedHistory(history: string[]) {
  mkdirSync(legacyTurnsDir(), { recursive: true });
  writeFileSync(resolve(legacyTurnsDir(), "2026-09.jsonl"), `${history.join("\n")}\n`);
}

function seedStreamedHistory(history: string[]) {
  mkdirSync(eventsDir(), { recursive: true });
  const asTurns = history.map((line, i) =>
    JSON.stringify({
      id: `streamed-${i}`,
      ts: `2026-09-01T10:${String(i).padStart(2, "0")}:00.000Z`,
      type: "turn",
      ...JSON.parse(line),
    })
  );
  writeFileSync(resolve(eventsDir(), "2026-09.jsonl"), `${asTurns.join("\n")}\n`);
}

function seedReplyHistory(replyWords: number) {
  seedHistory(Array.from({ length: 25 }, () => pastTurn(replyWords)));
}

function seedShortRepliesApprovedMore() {
  const reacted = (words: number, approved: number) =>
    Array.from({ length: 20 }, (_, i) =>
      pastTurn(words, i < approved ? "approved" : "follow-up")
    );
  seedHistory([...reacted(60, 10), ...reacted(300, 2)]);
}

function settleIntoFastShort(session: string): void {
  observeTurn("start", session, T0);

  for (const i of [1, 2, 3, 4]) fastShortTurn(session, i);
}

describe("checking whether the reply was short enough", () => {
  test("a reply too long for a user who wants less is logged with the hint and its numbers", () => {
    seedReplyHistory(200);
    settleIntoFastShort("s1");
    recordReply("s1", words(300), at(150));

    expect(hintOn("ok", "s1", at(160))).toBe(
      "<system-reminder>Interaction: the user still wants less. Your last reply was 300 words (usually 200); keep this one under 100 words.</system-reminder>"
    );
    expect(lastEvent().hinted).toBe(false);
  });

  test("the hint cites the user's own approvals when they favour shorter replies", () => {
    seedShortRepliesApprovedMore();
    settleIntoFastShort("s1");
    recordReply("s1", words(300), at(150));

    expect(hintOn("ok", "s1", at(160))).toContain(
      "Replies under 180 words were approved 50% of the time, longer ones 10%."
    );
  });

  test("a reply short enough earns no hint", () => {
    seedReplyHistory(200);
    settleIntoFastShort("s1");
    recordReply("s1", words(60), at(150));

    expect(hintOn("ok", "s1", at(160))).toBeNull();
  });

  test("without a history of replies, no target is made up", () => {
    settleIntoFastShort("s1");
    recordReply("s1", words(300), at(150));

    expect(hintOn("ok", "s1", at(160))).toBeNull();
  });

  test.each(["claude", "cursor"])(
    "on %s, logs it for each reply to a user who wants less",
    (agent) => {
      process.env.PAL_AGENT = agent;
      seedReplyHistory(200);
      settleIntoFastShort("s1");
      recordReply("s1", words(300), at(150));
      observeTurn("ok", "s1", at(160));

      const sessionTurns = loggedEvents().filter((e) => e.session === "s1");
      expect(sessionTurns.map((e) => e.complied)).toEqual([
        undefined,
        undefined,
        undefined,
        true,
        true,
        false,
      ]);
    }
  );

  test("once the user is back to usual, length is not nagged", () => {
    seedReplyHistory(200);
    settleIntoFastShort("s1");
    recordReply("s1", words(300), at(150));
    const back = hintOn(words(40), "s1", at(150 + 3 * 3600));

    expect(back).toContain("back to their usual pattern");
    expect(back).not.toContain("still wants less");
  });

  test("a label that asks for nothing in particular is not checked", () => {
    seedReplyHistory(200);
    observeTurn("start", "s1", T0);

    for (const i of [1, 2, 3, 4]) {
      recordReply("s1", "an answer", at(i * 200));
      observeTurn(words(100), "s1", at(i * 200 + 100));
    }

    recordReply("s1", words(300), at(1000));
    observeTurn(words(100), "s1", at(1100));

    expect(lastEvent().complied).toBeUndefined();
  });
});

function turn(overrides: Partial<MoodTurn>): MoodTurn {
  return {
    words: 30,
    gapSec: 120,
    afterBreak: false,
    skimmed: false,
    interrupted: false,
    repeated: false,
    corrected: false,
    ...overrides,
  };
}

describe("reading the sitting", () => {
  test("time away is not slowness: only the sitting after a break counts", () => {
    const quickThenAway = [
      turn({ gapSec: 10 }),
      turn({ gapSec: 10 }),
      turn({ gapSec: 10 }),
      turn({ gapSec: 4 * 3600, afterBreak: true }),
      turn({ gapSec: 150 }),
    ];

    expect(readMood(quickThenAway, DEFAULT_BASELINE).key).toBe("");
  });

  test("two rough turns out of the last four are friction", () => {
    const rough = [
      turn({}),
      turn({ corrected: true }),
      turn({}),
      turn({ repeated: true }),
    ];

    expect(readMood(rough, DEFAULT_BASELINE).key).toBe("friction");
  });

  test("two skimmed replies out of the last three are skimming", () => {
    const skims = [turn({ skimmed: true }), turn({}), turn({ skimmed: true })];

    expect(readMood(skims, DEFAULT_BASELINE).key).toBe("skimming");
  });
});
