import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, eventsSince, type LoggedEvent } from "../src/bronze/events";
import { feedbackCommand } from "../src/cli/feedback";
import { draftReminders } from "../src/context/draft-reminders";
import { messagesAtAnswer, patience, questionFor } from "../src/context/feedback-asking";
import { openQuestions, type Question } from "../src/context/feedback-questions";
import { feedbackReport } from "../src/context/feedback-report";
import { passOver, questionNow } from "../src/context/feedback-row";
import { skillCheckReport } from "../src/context/skill-check-report";
import { reload } from "../src/core/settings";
import { readRules } from "../src/opinions/adaptation-rules";
import { runCommand } from "../src/tools/lib/command";
import { captureConsole } from "./lib/console-capture";
import { draftWaitingSince } from "./lib/rules";
import { freshTestDir } from "./lib/test-home";

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 9, 1, 12);
const day = (n: number) => new Date(START + n * DAY_MS);

let HOME: string;

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  mkdirSync(resolve(HOME, "memory"), { recursive: true });
  process.env.PAL_HOME = HOME;
  delete process.env.CLAUDE_CODE_ENTRYPOINT;
  delete process.env.PAL_CHANNEL;
  delete process.env.PAL_CHANNEL_FILE;
  reload();
});

const question = (id: string): Question => ({
  id,
  kind: "rule",
  subject: id,
  askedSince: "",
  text: id,
  reasons: [],
});

const event = (type: string, id: string, n: number, more: object = {}) =>
  ({
    id: `${type}${id}${n}`,
    ts: day(n).toISOString(),
    type,
    question: id,
    ...more,
  }) as unknown as LoggedEvent;
const seen = (id: string, n: number) => event("feedback_seen", id, n);
const answered = (id: string, n: number, answer: string, messages = 0) =>
  event("feedback_answer", id, n, { answer, messages, place: "row" });

const A = question("a");
const B = question("b");
const askedOn = (n: number, events: LoggedEvent[], open = [A, B]) =>
  questionFor(open, events, day(n))?.id ?? null;

describe("which question the row shows", () => {
  test("the newest first, and none when nothing is open", () => {
    expect(askedOn(0, [])).toBe("a");
    expect(askedOn(0, [], [])).toBe(null);
  });

  test("the one the user already passed stays, also on the next day", () => {
    expect(askedOn(0, [seen("b", 0)])).toBe("b");
    expect(askedOn(1, [seen("b", 0)])).toBe("b");
  });

  test.each(["yes", "no", "later"])(
    "after %s the next one waits for another day",
    (answer) => {
      const events = [answered("b", 0, answer)];
      expect(askedOn(0, events, [A])).toBe(null);
      expect(askedOn(1, events, [A])).toBe("a");
    }
  );

  test("each ignored one doubles the days, up to 8, and an answer halves them", () => {
    const ignored = (count: number) =>
      Array.from({ length: count }, (_, i) => answered(`x${i}`, 0, "ignored"));
    expect([1, 2].map((n) => askedOn(n, ignored(1)))).toEqual([null, "a"]);
    expect([3, 4].map((n) => askedOn(n, ignored(2)))).toEqual([null, "a"]);
    expect([7, 8].map((n) => askedOn(n, ignored(5)))).toEqual([null, "a"]);
    expect(askedOn(4, [...ignored(5), answered("y", 0, "yes")])).toBe("a");
    expect(askedOn(3, [...ignored(5), answered("y", 0, "yes")])).toBe(null);
  });

  test("an ignored one comes back once, then the next is asked", () => {
    expect(askedOn(9, [answered("a", 0, "ignored")])).toBe("a");
    expect(askedOn(9, [answered("a", 0, "ignored"), answered("a", 1, "ignored")])).toBe(
      "b"
    );
  });
});

describe("how long a question stays", () => {
  const clicks = (waits: number[]) =>
    waits.map((wait, i) => answered(`q${i}`, i, "yes", wait));

  test.each([
    ["10 until ten clicks are known", [1, 1, 1, 1, 1, 1, 1, 1, 1], 10],
    ["nine of ten clicks and two more", [1, 2, 3, 4, 5, 6, 6, 6, 6, 14], 8],
    ["never under 3", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3],
    ["never over 15", [15, 15, 15, 15, 15, 15, 15, 15, 15, 15], 15],
  ])("%s", (_, waits, messages) => {
    expect(patience(clicks(waits))).toBe(messages);
  });

  test("an answer the row never waited for says nothing about waiting", () => {
    const untimed = Array.from({ length: 10 }, (_, i) => ({
      ...answered(`q${i}`, i, "yes"),
      messages: null,
    }));
    expect(patience(untimed)).toBe(10);
  });

  test("a late answer from elsewhere counts as the longest wait, a click in the row as it was", () => {
    const back = [answered("a", 0, "ignored")];
    expect(messagesAtAnswer("a", "row", [seen("a", 0), seen("a", 0)])).toBe(2);
    expect(messagesAtAnswer("a", "row", back)).toBe(0);
    expect(messagesAtAnswer("a", "command", back)).toBe(15);
    expect(messagesAtAnswer("a", "panel", back)).toBe(15);
    expect(messagesAtAnswer("a", "panel", [])).toBe(null);
  });
});

function suggestion(skill = "orchard"): string {
  return appendEvent(
    "skill_check",
    {
      skill,
      use: `u-${skill}`,
      outcome: "judged",
      cause: "skill",
      suggested: true,
      evidence: {},
    },
    { content: { suggestion: "Replace push\nwith publish.", step: "Run push" } }
  ) as string;
}

async function run(...args: string[]) {
  const { log, restore } = captureConsole();

  try {
    const code = await runCommand(feedbackCommand, args, ["pal", "cli", "feedback"]);

    return { code, out: log.join("\n") };
  } finally {
    restore();
  }
}

const outcomes = () => eventsSince("feedback_answer", new Date(0));

describe("an answer goes to the store it is about", () => {
  test.each([
    ["yes", "right"],
    ["no", "wrong"],
  ])("%s marks a skill fix %s, and the question leaves", async (given, label) => {
    const check = suggestion();
    const [asked] = openQuestions();
    expect(asked.text).toBe(
      "Would this fix the skill orchard? Replace push with publish."
    );
    expect((await run("answer", asked.id, given, "--from", "row")).code).toBe(0);
    const [{ suggestions }] = skillCheckReport(60).skills;
    expect([suggestions[0].id, suggestions[0].label]).toEqual([check, label as never]);
    expect(openQuestions()).toEqual([]);
    expect(outcomes()).toMatchObject([
      { question: asked.id, kind: "skill-fix", answer: given, messages: 0, place: "row" },
    ]);
  });

  test.each([
    ["yes", "approved"],
    ["no", "denied"],
    ["later", "draft"],
  ])("%s leaves a rule draft %s", async (given, status) => {
    const { id } = draftWaitingSince(day(0).toISOString());
    expect((await run("answer", `rule-${id}`, given)).code).toBe(0);
    expect(readRules().map((rule) => rule.status)).toEqual([status as never]);
  });

  test("an unknown question, a second answer and a made-up word are refused", async () => {
    suggestion();
    const [{ id }] = openQuestions();
    expect((await run("answer", id, "ignored")).code).not.toBe(0);
    expect((await run("answer", "rule-none", "yes")).code).toBe(1);
    await run("answer", id, "yes");
    expect((await run("answer", id, "no")).code).toBe(1);
    expect(outcomes().length).toBe(1);
  });
});

test("the tenth message past a question makes it ignored, which answers nothing", () => {
  suggestion();
  const { id } = questionNow() as Question;

  for (let n = 0; n < 9; n++) passOver(id, "1.0.0");
  expect(questionNow()?.id).toBe(id);
  expect(outcomes()).toEqual([]);
  passOver(id, "1.0.0");
  expect(outcomes()).toMatchObject([
    { answer: "ignored", messages: 10, palVersion: "1.0.0", place: "row" },
  ]);
  expect(questionNow()).toBe(null);
  expect(openQuestions().map((q) => q.id)).toEqual([id]);
});

test.each(["later", "ignored"])(
  "another session still on a question that got %s today counts nothing",
  (answer) => {
    suggestion();
    const { id } = questionNow() as Question;
    appendEvent("feedback_answer", { question: id, answer, place: "row" });
    passOver(id, "1.0.0");
    expect(eventsSince("feedback_seen", new Date(0))).toEqual([]);
    expect(questionNow(id)).toBe(null);
  }
);

test("a newer question never takes the place of the one on show", () => {
  suggestion("orchard");
  const { id } = questionNow() as Question;
  appendEvent(
    "skill_check",
    { skill: "pages", use: "u2", outcome: "judged", suggested: true, evidence: {} },
    { ts: new Date(Date.now() + 1).toISOString(), content: { suggestion: "New." } }
  );
  const later = new Date(Date.now() + 1000);
  expect(openQuestions(later)[0].id).not.toBe(id);
  expect(questionNow(id, later)?.id).toBe(id);
  expect(questionNow(undefined, later)?.id).not.toBe(id);
});

test("text Claude Code cannot draw is taken out", () => {
  appendEvent(
    "skill_check",
    { skill: "s", use: "u", outcome: "judged", suggested: true, evidence: {} },
    { content: { suggestion: "a\u001b[31mb\u0000c\u202ed", step: "x\u0007y" } }
  );
  const [{ text, reasons }] = openQuestions();
  expect(text).toBe("Would this fix the skill s? a [31mb c d");
  expect(reasons[0]).toBe("The step: x y");
});

test("the row gets the question and the list as JSON, and its message counts first", async () => {
  suggestion();
  const [{ id }] = openQuestions();
  const shown = JSON.parse((await run("now", "--shown", id, "--passed")).out);
  expect([shown.question.id, shown.open.length]).toEqual([id, 1]);
  expect(eventsSince("feedback_seen", new Date(0))).toMatchObject([{ question: id }]);

  for (const more of [["--shown", "gone", "--passed"], ["--shown", id], ["--passed"]])
    expect(JSON.parse((await run("now", ...more)).out).question.id).toBe(id);
  expect(eventsSince("feedback_seen", new Date(0)).length).toBe(1);
  expect((await run()).out).toContain(`pal cli feedback answer ${id} yes|no|later`);
});

test("the setting empties the row and leaves the list", () => {
  suggestion();
  writeFileSync(
    resolve(HOME, "memory", "pal-settings.json"),
    JSON.stringify({ dynamicContext: { feedbackRow: false } })
  );
  reload();
  expect(questionNow()).toBe(null);
  expect(openQuestions().length).toBe(1);
});

describe("who asks about a rule draft", () => {
  const NOW = day(40);
  const rowUsed = (n: number, more: object = { question: "old", place: "row" }) =>
    appendEvent("feedback_answer", more as never, { ts: day(n).toISOString() });
  const agentAsks = () => draftReminders(NOW).length;

  beforeEach(() => {
    process.env.CLAUDE_CODE_ENTRYPOINT = "cli";
    draftWaitingSince(day(38).toISOString());
  });

  test("the agent, until the row is known to work here", () => {
    expect(agentAsks()).toBe(1);
    rowUsed(9);
    expect(agentAsks()).toBe(1);
    rowUsed(37, { question: "old", place: "command" });
    expect(agentAsks()).toBe(1);
  });

  test("the row alone, where it works and has the draft on show", () => {
    rowUsed(11);
    expect(agentAsks()).toBe(0);
  });

  test("the agent, once a row nobody sees left the draft alone for two days of work", () => {
    rowUsed(11);
    const worked = (n: number) =>
      appendEvent("turn", {}, { ts: day(n).toISOString(), session: `s${n}` });
    worked(39);
    expect(agentAsks()).toBe(0);
    worked(40);
    expect(agentAsks()).toBe(1);
  });

  test("nobody again today, after Later in the row", async () => {
    const { id } = questionNow() as Question;
    await run("answer", id, "later", "--from", "row");
    expect(questionNow()).toBe(null);
    expect(draftReminders()).toEqual([]);
  });

  test("the agent, where there is no row: in another agent, or switched off", () => {
    rowUsed(11);
    delete process.env.CLAUDE_CODE_ENTRYPOINT;
    expect(agentAsks()).toBe(1);
    process.env.CLAUDE_CODE_ENTRYPOINT = "cli";
    writeFileSync(
      resolve(HOME, "memory", "pal-settings.json"),
      JSON.stringify({ dynamicContext: { feedbackRow: false } })
    );
    reload();
    expect(agentAsks()).toBe(1);
  });

  test("the agent, while the row is busy with another question", () => {
    rowUsed(40);
    expect(agentAsks()).toBe(1);
  });

  test("nobody, with learned rules off", () => {
    writeFileSync(
      resolve(HOME, "memory", "pal-settings.json"),
      JSON.stringify({ dynamicContext: { adaptationRules: false } })
    );
    reload();
    expect([agentAsks(), openQuestions(NOW).length]).toEqual([0, 0]);
  });

  test("a draft passed in the row was met that day, noted once", () => {
    const { id } = questionNow() as Question;
    passOver(id, "1.0.0");
    passOver(id, "1.0.0");
    expect(eventsSince("rule_draft_shown", new Date(0))).toMatchObject([
      { rule: id.replace("rule-", "") },
    ]);
  });
});

test("the report counts per type and version, clicks only, and holds no words", async () => {
  const gave = (kind: string, palVersion: string, answer: string, place = "row") =>
    appendEvent("feedback_answer", { question: "q", kind, palVersion, answer, place });
  gave("rule", "1.0.0", "yes");
  gave("rule", "1.0.0", "ignored");
  gave("rule", "1.0.1", "no");
  gave("rule", "1.0.1", "no", "command");
  expect(feedbackReport()).toEqual({
    counts: [
      {
        kind: "rule",
        palVersion: "1.0.0",
        shown: 2,
        yes: 1,
        no: 0,
        later: 0,
        ignored: 1,
      },
      {
        kind: "rule",
        palVersion: "1.0.1",
        shown: 1,
        yes: 0,
        no: 1,
        later: 0,
        ignored: 0,
      },
    ],
    shown: 3,
    answered: 2,
    verdict: "too early",
  });

  for (let n = 0; n < 27; n++) gave("rule", "1.0.1", "later");
  expect(feedbackReport().verdict).toBe("not met");

  for (let n = 0; n < 8; n++) gave("rule", "1.0.1", "yes");
  expect(feedbackReport().verdict).toBe("met");
  expect((await run("report")).out).toContain("rule, PAL 1.0.0: shown 2, yes 1");
});
