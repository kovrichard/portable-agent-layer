import { beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { textsOf } from "../src/bronze/event-texts";
import {
  type AppendOptions,
  appendEvent,
  contentDir,
  type LoggedEvent,
  parseLines,
} from "../src/bronze/events";
import { forget, unforget } from "../src/bronze/evidence";
import { checkSkillUses } from "../src/context/skill-check";
import { skillCheckReport } from "../src/context/skill-check-report";
import { type PalSettingsData, write } from "../src/core/settings";
import type { inference } from "../src/inference/inference";
import type { InferenceOptions, InferenceResult } from "../src/inference/inference-types";
import { forgottenIds } from "../src/silver/forgotten";
import { checksMade, skillCheckEvents } from "../src/silver/skill-checks";
import { loadedSkill, storedSkill } from "../src/usage/loaded-skill";
import { freshTestDir } from "./lib/test-home";

const NOW = new Date();
const SKILL = "# Pages\n\n1. Run `pal cli pages push`.\n2. Tell the user the address.\n";

let asked: InferenceOptions[];
let minute: number;

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  mkdirSync(resolve(process.env.PAL_HOME, "memory"), { recursive: true });
  settings({});
  asked = [];
  minute = 0;
});

const settings = (data: PalSettingsData) => write(data);

const CLEAN = { followed: "yes", useful: "yes", cause: "none" };
const FAULT = {
  followed: "no",
  useful: "partly",
  cause: "skill",
  step: "Run pal cli pages push",
  quote: "unknown command 'push'",
  suggestion: "Replace push with publish in step 1.",
};

const model =
  (
    verdict: Record<string, unknown> | string = CLEAN,
    more: Partial<InferenceResult> = {}
  ) =>
  async (opts: InferenceOptions): Promise<InferenceResult> => {
    asked.push(opts);
    const output =
      typeof verdict === "string"
        ? verdict
        : JSON.stringify({ step: "", quote: "", suggestion: "", ...verdict });

    return {
      success: true,
      output,
      model: "judge-1",
      usage: { costUsd: 0.04 },
      ...more,
    };
  };

/** Each event one minute after the last, two days before NOW unless told otherwise. */
function log(
  type: "turn" | "tool_call" | "reply" | "compaction",
  fields: Record<string, unknown>,
  content: Record<string, unknown>,
  options: AppendOptions = {}
): string {
  const ts = new Date(NOW.getTime() - 2 * 86_400_000 + minute++ * 60_000).toISOString();

  return appendEvent(type, fields, { session: "s1", ts, content, ...options }) as string;
}

const says = (prompt: string, more: Record<string, unknown> = {}, options = {}) =>
  log("turn", { reaction: "follow-up", ...more }, { prompt }, options);
const load = (skill = "pages", options = {}, hash = "h1") =>
  log(
    "tool_call",
    { tool: "Skill", skill, skillHash: hash, outcome: "ok" },
    { tool: "Skill", input: { skill }, skillText: SKILL },
    options
  );
const runs = (command: string, reason?: string, more: Record<string, unknown> = {}) =>
  log(
    "tool_call",
    { tool: "Bash", outcome: reason ? "failed" : "ok", ...more },
    { tool: "Bash", input: { command }, ...(reason && { reason }) }
  );
const replies = (reply: string, narration: string[] = []) =>
  log("reply", { words: 3 }, { reply, narration, thinking: ["private"] });

/** A use with something done in it, so there is something to judge. */
function used(skill = "pages", options = {}, hash = "h1"): string {
  const id = load(skill, options, hash);
  log(
    "tool_call",
    { tool: "Bash", outcome: "ok" },
    { tool: "Bash", input: { command: "ls" } },
    options
  );

  return id;
}

/** `count` skills, each used in a session of its own. */
function usedApart(count: number): void {
  for (let i = 0; i < count; i++) used(`skill${i}`, { session: `own${i}` });
}

const textOf = (check: LoggedEvent) => textsOf([check], ["skill_check"]).get(check.id);

function brokenUse(): string {
  says("put the page online");
  const id = load();
  runs("pal cli pages push", "error: unknown command 'push'");
  replies("It is online.", ["push is gone, I use publish"]);

  return id;
}

const checks = () =>
  skillCheckEvents().map(({ outcome, due, cause }) => ({ outcome, due, cause }));

describe("a finished use of a skill", () => {
  test("is judged, and recorded with its counts, its verdict and what it cost", async () => {
    const use = brokenUse();
    await checkSkillUses(model(FAULT), NOW);
    const [check] = skillCheckEvents();
    const failedCall = expect.any(String);

    expect(check).toMatchObject({
      skill: "pages",
      use,
      hash: "h1",
      session: "s1",
      ended: "silence",
      turns: 0,
      evidence: { failed: 1, missing: 1, corrected: 0, retried: 0, deviated: 0 },
      due: "new",
      outcome: "judged",
      followed: "no",
      useful: "partly",
      cause: "skill",
      suggested: true,
      model: "judge-1",
      costUsd: 0.04,
    });
    expect(textOf(check)).toMatchObject({
      step: "Run pal cli pages push",
      quoted: { id: failedCall, at: 28, length: 21 },
      suggestion: "Replace push with publish in step 1.",
      evidence: { failed: [failedCall] },
    });
    expect(skillCheckReport(7).skills[0].suggestions[0].quote).toBe(
      "unknown command 'push"
    );
  });

  test("is told with the skill at load time, the request and the steps, never the thinking", async () => {
    brokenUse();
    await checkSkillUses(model(), NOW);
    const user = asked[0]?.user ?? "";

    expect(user).toContain("2. Tell the user the address.");
    expect(user).toContain("USER, before the load: put the page online");
    expect(user).toContain("CALL FAILED, Bash: pal cli pages push");
    expect(user).toContain("AGENT: push is gone, I use publish");
    expect(user).toContain("AGENT: It is online.");
    expect(user).not.toContain("private");
    expect(asked[0]?.sessionId).toBe("s1");
  });

  test("is looked at once, however many sweeps follow", async () => {
    brokenUse();
    await checkSkillUses(model(), NOW);
    await checkSkillUses(model(), NOW);

    expect(asked).toHaveLength(1);
    expect(checks()).toHaveLength(1);
  });

  test("waits while the session may still go on", async () => {
    brokenUse();
    await checkSkillUses(model(), new Date(NOW.getTime() - 47 * 3_600_000));

    expect(checks()).toEqual([]);
  });
});

describe("whether a model is asked", () => {
  test("not again after a clean check, until its turn comes", async () => {
    for (let i = 0; i < 3; i++) used();
    await checkSkillUses(model(), NOW);

    expect(checks()).toEqual([
      { outcome: "judged", due: "new", cause: "none" },
      { outcome: "not-due", due: null, cause: null },
      { outcome: "judged", due: "interval", cause: "none" },
    ]);
  });

  test("at once when the skill changed, when it was at fault, or on clear evidence", async () => {
    used();
    used("pages", {}, "h2");
    await checkSkillUses(model(FAULT_WITHOUT_PROOF_NEEDED), NOW);
    expect(checks().map((c) => c.due)).toEqual(["new", "changed"]);

    used("pages", {}, "h2");
    says("no, the other page", { reaction: "corrected" });
    await checkSkillUses(model(), NOW);
    expect(checks().at(-1)?.due).toBe("evidence");
  });

  test("never past the daily limit; the use keeps what code counted", async () => {
    settings({ skillChecks: { perDay: 1 } });
    usedApart(2);
    await checkSkillUses(model(), NOW);

    expect(checks().map((c) => c.outcome)).toEqual(["judged", "over-limit"]);
    expect(asked).toHaveLength(1);
  });

  test("a limit that is no number is the usual one", async () => {
    settings({ skillChecks: { perDay: "three" as unknown as number } });
    usedApart(5);
    await checkSkillUses(model(), NOW);

    expect(asked).toHaveLength(3);
  });

  test("not at all while the event log cannot count the call", async () => {
    usedApart(2);
    const month = `${NOW.toISOString().slice(0, 7)}.jsonl`;
    const thisMonth = resolve(storeLocation("events"), month);
    appendEvent("compaction", {});
    chmodSync(thisMonth, 0o444);

    for (let sweep = 0; sweep < 2; sweep++)
      await checkSkillUses(model(), NOW).catch(() => null);
    expect(asked).toHaveLength(0);
    chmodSync(thisMonth, 0o644);
    await checkSkillUses(model(), NOW);

    expect(asked).toHaveLength(2);
  });

  test("not at all when switched off, and nothing is recorded", async () => {
    settings({ dynamicContext: { skillChecks: false } });
    brokenUse();
    await checkSkillUses(model(), NOW);

    expect([asked, checks()]).toEqual([[], []]);
  });

  test("once, when two stops start a sweep at the same moment, and the limit holds", async () => {
    usedApart(5);
    await Promise.all([1, 2, 3, 4].map(() => checkSkillUses(model(), NOW)));

    expect(asked).toHaveLength(3);
    expect(checksMade()).toHaveLength(5);
  });

  test("not about a use another sweep has looked at since this one began", async () => {
    used("first", { session: "a" });
    const second = used("second", { session: "b" });
    const slow: typeof inference = (opts) => {
      appendEvent("skill_check", { skill: "second", use: second, outcome: "judged" });

      return model()(opts);
    };
    await checkSkillUses(slow, NOW);

    expect(asked).toHaveLength(1);
    expect(checksMade()).toHaveLength(2);
  });

  test("the limit counts every call, also two about the same use", async () => {
    settings({ skillChecks: { perDay: 2 } });

    for (let i = 0; i < 2; i++)
      appendEvent("skill_check", {
        skill: "old",
        use: "same",
        outcome: "judged",
        costUsd: 0.5,
      });
    used();
    await checkSkillUses(model(), NOW);

    expect(asked).toHaveLength(0);
    expect(skillCheckReport(7, "old").skills[0]).toMatchObject({ uses: 1, costUsd: 1 });
  });

  test("a call that blew up counts as made", async () => {
    used();
    await checkSkillUses(() => Promise.reject(new Error("broken pipe")), NOW);

    expect(checks()).toEqual([{ outcome: "failed", due: "new", cause: null }]);
  });
});

describe("skills loaded for the same work", () => {
  const toldTo = (skill: string) =>
    asked.find((opts) => opts.user.includes(`<skill name="${skill}">`))?.user ?? "";

  test("share what follows, and each is told of the other", async () => {
    says("put the page online and write the note");
    load("pages");
    load("notes");
    runs("pal cli pages push", "error: unknown command 'push'");
    await checkSkillUses(model(), NOW);

    for (const [skill, other] of [
      ["pages", "notes"],
      ["notes", "pages"],
    ]) {
      expect(toldTo(skill)).toContain("CALL FAILED, Bash: pal cli pages push");
      expect(toldTo(skill)).toContain(`for the same work as ${other}`);
    }

    expect(skillCheckEvents()[0]).toMatchObject({
      skill: "pages",
      evidence: { missing: 1 },
    });
  });

  test("a load with no work after it is no verdict and no clean check", async () => {
    load();
    load();
    runs("pal cli pages push");
    await checkSkillUses(model(), NOW);

    expect(checks()).toEqual([
      { outcome: "no-work", due: null, cause: null },
      { outcome: "judged", due: "new", cause: "none" },
    ]);
  });
});

describe("a skill of several files", () => {
  const STYLE = "# Style\n\nEvery title ends with a full stop.\n";

  /** The skill on disk, its use logged by the hook's own reader. */
  function loadFromDisk(files: Record<string, string>): string {
    const dir = resolve(process.env.PAL_HOME ?? "", "skills", "pages");
    mkdirSync(dir, { recursive: true });

    for (const [name, text] of Object.entries({ "SKILL.md": SKILL, ...files }))
      writeFileSync(resolve(dir, name), text);
    const skill = loadedSkill("pages");

    log(
      "tool_call",
      { tool: "Skill", skill: "pages", skillHash: skill?.hash, outcome: "ok" },
      storedSkill(skill)
    );

    return dir;
  }

  const TITLE_FAULT = {
    ...FAULT,
    step: "Every title ends with a full stop.",
    quote: "no full stops in titles, ever",
  };

  test("the model is told which files it does not see", async () => {
    loadFromDisk({ "style.md": STYLE, "push.ts": "export {};" });
    runs("pal cli pages push");
    await checkSkillUses(model(), NOW);
    const user = asked[0].user;

    expect(user).toContain("you do not see them");
    expect(user).toContain("push.ts\nstyle.md");
    expect(user).not.toContain("Every title");
  });

  test("a fault may stand in a file the agent opened, and only in such a file", async () => {
    const dir = loadFromDisk({ "style.md": STYLE });
    says("no full stops in titles, ever");
    runs(`cat ${dir}/style.md`);
    await checkSkillUses(model(TITLE_FAULT), NOW);
    loadFromDisk({ "style.md": STYLE });
    says("no full stops in titles, ever");
    runs("ls");
    await checkSkillUses(model(TITLE_FAULT), NOW);

    expect(asked[0].user).toContain("Every title ends with a full stop.");
    expect(checks().map((c) => c.outcome)).toEqual(["judged", "refused"]);
  });

  test("a file that changed since the load is not passed off as what the agent read", async () => {
    const dir = loadFromDisk({ "style.md": STYLE });
    runs(`cat ${dir}/style.md`);
    writeFileSync(resolve(dir, "style.md"), "# Style\n\nNo full stops.\n");
    await checkSkillUses(model(), NOW);

    expect(asked[0].user).not.toContain("No full stops.");
    expect(asked[0].user).toContain("you do not see them");
  });
});

/** The agent's own slip: trouble, but a clean check of the skill. */
const FAULT_WITHOUT_PROOF_NEEDED = { ...CLEAN, followed: "partly", cause: "agent" };

describe("what does not count", () => {
  test("a subagent's use, another machine's, and a skill PAL has no files of", async () => {
    log(
      "tool_call",
      { tool: "Skill", skill: "pages", skillHash: "h1", agentId: "a1", outcome: "ok" },
      { skillText: SKILL }
    );
    load("pages", { attribution: { machine: "laptop" } });
    log(
      "tool_call",
      { tool: "Skill", skill: "built-in", outcome: "ok" },
      { tool: "Skill" }
    );
    await checkSkillUses(model(), NOW);

    expect([asked, checks()]).toEqual([[], []]);
  });

  test("a subagent's calls are not part of the stretch", async () => {
    used();
    runs("pal cli pages push", "unknown command 'push'", { agentId: "a1" });
    await checkSkillUses(model(), NOW);

    expect(asked[0]?.user).not.toContain("CALL FAILED");
  });

  test("a made-up quote: the answer is kept for the record, not its verdict", async () => {
    brokenUse();
    await checkSkillUses(model({ ...FAULT, quote: "permission denied" }), NOW);
    const [check] = skillCheckEvents();

    expect(check).toMatchObject({ outcome: "refused", cause: null, suggested: false });
    expect(textOf(check)).toMatchObject({
      refused: "quote",
      said: { quote: "permission denied" },
    });
  });

  test("a call that failed is recorded as such, and the next use is asked about again", async () => {
    used();
    used();
    await checkSkillUses(model("", { success: false, output: undefined }), NOW);

    expect(checks()).toEqual([
      { outcome: "failed", due: "new", cause: null },
      { outcome: "failed", due: "new", cause: null },
    ]);
  });

  test("a message the user told PAL to forget is never sent", async () => {
    used();
    const secret = says("the code word is heron");
    says("go on");
    forget(secret);
    await checkSkillUses(model(), NOW);

    expect(forgottenIds()).toEqual(new Set([secret]));
    expect(asked[0]?.user).toContain("go on");
    expect(asked[0]?.user).not.toContain("heron");
  });
});

describe("what the user forgets after the check", () => {
  const rowsWith = (word: string) =>
    readdirSync(contentDir())
      .flatMap((file) => parseLines<{ type: string }>(resolve(contentDir(), file)))
      .filter((row) => JSON.stringify(row).includes(word))
      .map((row) => row.type);
  const shown = () => JSON.stringify(skillCheckReport(7));

  async function checkedWithSecret(suggestion: string): Promise<string> {
    used();
    const secret = says("no, the code word is heron", { reaction: "corrected" });
    await checkSkillUses(
      model({ ...FAULT, quote: "the code word is heron", suggestion }),
      NOW
    );

    return secret;
  }

  test("was never copied into the check, neither as evidence nor as its quote", async () => {
    await checkedWithSecret("Ask for the word first.");

    expect(skillCheckEvents()[0]).toMatchObject({
      outcome: "judged",
      evidence: { corrected: 1 },
    });
    expect(rowsWith("heron")).toEqual(["turn"]);
    expect(shown()).toContain("the code word is heron");
  });

  test("leaves the command's output, with the model's own words about it, until it is taken back", async () => {
    const secret = await checkedWithSecret("Say that the word is heron.");
    forget(secret);
    expect(shown()).not.toContain("heron");
    expect(skillCheckReport(7).skills[0].suggestions).toEqual([]);

    unforget(secret);
    expect(shown()).toContain("Say that the word is heron.");
  });
});

describe("which events belong to a use", () => {
  const builtIn = () => log("tool_call", { tool: "Skill", skill: "built-in" }, {});
  const typedSkill = () => says("/notes", { command: "notes", skillHash: "h9" });

  test.each([
    ["a skill PAL has no files of", builtIn],
    ["a skill the user typed", typedSkill],
  ])("it ends at %s", async (_, next) => {
    used();
    next();
    runs("pal cli pages push", "error: unknown command 'push'");
    await checkSkillUses(model(), NOW);
    const [check] = skillCheckEvents();

    expect(check).toMatchObject({ skill: "pages", ended: "next-skill" });
    expect(check).toMatchObject({ evidence: { failed: 0 } });
  });

  test("it goes on after a slash command that is no skill", async () => {
    used();
    says("/compact", { command: "compact" });
    runs("pal cli pages push", "error: unknown command 'push'");
    await checkSkillUses(model(), NOW);

    expect(skillCheckEvents()[0]).toMatchObject({
      ended: "silence",
      evidence: { failed: 1 },
    });
  });

  test("a compaction is no work done with the skill", async () => {
    load();
    log("compaction", { trigger: "auto" }, {});
    await checkSkillUses(model(), NOW);

    expect(checks()).toMatchObject([{ outcome: "no-work" }]);
  });

  test("they are told in the order they happened, whatever order the log has", async () => {
    const later = new Date(NOW.getTime() - 86_400_000 - 3_600_000).toISOString();
    log("reply", { words: 3 }, { reply: "It is online." }, { ts: later });
    used();
    await checkSkillUses(model(), NOW);
    const user = asked[0]?.user ?? "";

    expect(user).toContain("CALL ok, Bash: ls\nAGENT: It is online.\n");
  });

  test("how far it is followed is learned from the skill's own earlier uses", async () => {
    for (let i = 0; i < 10; i++) {
      appendEvent("skill_check", { skill: "pages", use: `p${i}`, lastSign: 7 });
      appendEvent("skill_check", { skill: "notes", use: `n${i}`, lastSign: 0 });
      appendEvent("skill_check", { skill: "pages", use: `none${i}`, lastSign: null });
    }

    used();

    for (let i = 0; i < 12; i++) says(`message ${i}`);
    await checkSkillUses(model(), NOW);

    expect(skillCheckEvents().at(-1)).toMatchObject({ outcome: "judged", turns: 8 });
  });
});

describe("what a check keeps", () => {
  const checkOf = async (verdict: Parameters<typeof model>[0]) => {
    await checkSkillUses(model(verdict), NOW);
    const [check] = skillCheckEvents();

    return { check, text: textOf(check) };
  };

  test("a use whose load was forgotten is named as such, and no model is asked", async () => {
    forget(used());
    await checkSkillUses(model(), NOW);

    expect([asked, checks()]).toEqual([
      [],
      [{ outcome: "forgotten", due: null, cause: null }],
    ]);
  });

  test("a quote from the request is kept as its place in the request", async () => {
    const request = says("put the page online");
    used();
    const { text } = await checkOf({ ...FAULT, quote: "put the page online" });

    expect(text?.quoted).toMatchObject({ id: request, at: 0, length: 19 });
  });

  test("a refused answer repeats no quote that stands in an event", async () => {
    brokenUse();
    const { text } = await checkOf({ ...FAULT, step: "Ask the team for a review" });

    expect(text).toMatchObject({ refused: "step", said: { cause: "skill" } });
    expect(text?.said).not.toHaveProperty("quote");
  });

  test("ten failed calls by their place, and all of them counted", async () => {
    load();
    const failed = Array.from({ length: 12 }, () =>
      runs("pal cli pages push", "Exit code 1")
    );
    const { check, text } = await checkOf(CLEAN);

    expect(check).toMatchObject({ evidence: { failed: 12 } });
    expect(text?.evidence).toMatchObject({ failed: failed.slice(0, 10) });
  });

  test("a command that never ran by its name", async () => {
    used();
    const { text } = await checkOf(CLEAN);

    expect(text?.evidence).toMatchObject({ unused: ["pal cli pages push"] });
  });

  test("the events the model was shown, each once, and none when it was not asked", async () => {
    settings({ skillChecks: { perDay: 1 } });
    const request = says("put the page online");
    load();
    const ran = runs("ls");
    used("second", { session: "s2" });
    await checkSkillUses(model(), NOW);
    const [judged, overLimit] = skillCheckEvents().map(textOf);

    expect(judged?.shown).toEqual([request, ran]);
    expect(overLimit).not.toHaveProperty("shown");
  });

  test("an empty answer is a failed call, also one that tells no cost", async () => {
    used();
    await checkSkillUses(model("", { usage: undefined }), NOW);

    expect(skillCheckEvents()).toMatchObject([{ outcome: "failed", costUsd: null }]);
  });
});

test("a use is followed no further than the limit, but its last trace is measured beyond", async () => {
  load();

  for (let i = 0; i < 9; i++) says(`message ${i}`);
  runs("pal cli pages push");
  await checkSkillUses(model(), NOW);

  expect(skillCheckEvents()[0]).toMatchObject({ turns: 5, lastSign: 9 });
  expect(asked[0]?.user).toContain("message 4");
  expect(asked[0]?.user).not.toContain("message 5");
});
