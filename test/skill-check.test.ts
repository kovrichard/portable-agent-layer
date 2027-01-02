import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { textsOf } from "../src/bronze/event-texts";
import { type AppendOptions, appendEvent } from "../src/bronze/events";
import { forget } from "../src/bronze/evidence";
import { checkSkillUses } from "../src/context/skill-check";
import { type PalSettingsData, write } from "../src/core/settings";
import type { InferenceOptions, InferenceResult } from "../src/inference/inference-types";
import { forgottenIds } from "../src/silver/forgotten";
import { skillCheckEvents } from "../src/silver/skill-checks";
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
  type: "turn" | "tool_call" | "reply",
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
    expect(textsOf([check], ["skill_check"]).get(check.id)).toMatchObject({
      step: "Run pal cli pages push",
      quote: "unknown command 'push'",
      suggestion: "Replace push with publish in step 1.",
      evidence: { failed: ["pal cli pages push → error: unknown command 'push'"] },
    });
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
    for (let i = 0; i < 3; i++) load();
    await checkSkillUses(model(), NOW);

    expect(checks()).toEqual([
      { outcome: "judged", due: "new", cause: "none" },
      { outcome: "not-due", due: null, cause: null },
      { outcome: "judged", due: "interval", cause: "none" },
    ]);
  });

  test("at once when the skill changed, when it was at fault, or on clear evidence", async () => {
    load();
    load("pages", {}, "h2");
    await checkSkillUses(model(FAULT_WITHOUT_PROOF_NEEDED), NOW);
    expect(checks().map((c) => c.due)).toEqual(["new", "changed"]);

    load("pages", {}, "h2");
    says("no, the other page", { reaction: "corrected" });
    await checkSkillUses(model(), NOW);
    expect(checks().at(-1)?.due).toBe("evidence");
  });

  test("never past the daily limit; the use keeps what code counted", async () => {
    settings({ skillChecks: { perDay: 1 } });
    load("pages");
    load("other");
    await checkSkillUses(model(), NOW);

    expect(checks().map((c) => c.outcome)).toEqual(["judged", "over-limit"]);
    expect(asked).toHaveLength(1);
  });

  test("not at all when switched off, and nothing is recorded", async () => {
    settings({ dynamicContext: { skillChecks: false } });
    brokenUse();
    await checkSkillUses(model(), NOW);

    expect([asked, checks()]).toEqual([[], []]);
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
    load();
    runs("pal cli pages push", "unknown command 'push'", { agentId: "a1" });
    await checkSkillUses(model(), NOW);

    expect(asked[0]?.user).not.toContain("CALL FAILED");
  });

  test("a made-up quote: the answer is kept for the record, not its verdict", async () => {
    brokenUse();
    await checkSkillUses(model({ ...FAULT, quote: "permission denied" }), NOW);
    const [check] = skillCheckEvents();

    expect(check).toMatchObject({ outcome: "refused", cause: null, suggested: false });
    expect(textsOf([check], ["skill_check"]).get(check.id)).toMatchObject({
      refused: "quote",
      quote: "permission denied",
    });
  });

  test("a call that failed is recorded as such, and the next use is asked about again", async () => {
    load();
    load();
    await checkSkillUses(model("", { success: false, output: undefined }), NOW);

    expect(checks()).toEqual([
      { outcome: "failed", due: "new", cause: null },
      { outcome: "failed", due: "new", cause: null },
    ]);
  });

  test("a message the user told PAL to forget is never sent", async () => {
    load();
    const secret = says("the code word is heron");
    says("go on");
    forget(secret);
    await checkSkillUses(model(), NOW);

    expect(forgottenIds()).toEqual(new Set([secret]));
    expect(asked[0]?.user).toContain("go on");
    expect(asked[0]?.user).not.toContain("heron");
  });
});

test("a use is followed no further than the limit, but its last trace is measured beyond", async () => {
  load();

  for (let i = 0; i < 9; i++) says(`message ${i}`);
  runs("pal cli pages push");
  await checkSkillUses(model(), NOW);

  expect(skillCheckEvents()[0]).toMatchObject({ turns: 6, lastSign: 9 });
  expect(asked[0]?.user).toContain("message 5");
  expect(asked[0]?.user).not.toContain("message 6");
});
