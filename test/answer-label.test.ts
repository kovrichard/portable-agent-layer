import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { paths } from "../src/core/paths";
import { reload } from "../src/core/settings";
import {
  judgeAnswer,
  labelOf,
  labelPendingAnswers,
  queueAnswerLabels,
  sortAnswers,
} from "../src/hooks/handlers/answer-label";
import type { inference } from "../src/inference/inference";
import {
  labelSchema,
  labelUser,
  parseAnswerLabel,
  ruleLabel,
} from "../src/opinions/answer-label";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = resolve(freshTestDir(import.meta.file), "home");
  reload();
});

const OPTIONS = [{ label: "Ship it (Recommended)" }, { label: "Wait" }];

function answered(answers: Record<string, string>, questions = ["Ship?"]) {
  return {
    hook_event_name: "PostToolUse",
    session_id: "s1",
    tool_name: "AskUserQuestion",
    tool_use_id: "toolu_1",
    tool_input: {
      questions: questions.map((question) => ({ question, options: OPTIONS })),
      answers,
    },
    tool_response: {},
  };
}

function fakeDeps() {
  const spawned: string[][] = [];

  return {
    spawned,
    deps: {
      spawn: (_: string, args: string[]) => void spawned.push(args),
      canInfer: () => true,
    },
  };
}

const labels = () => eventsSince("answer_labelled", new Date(0));

describe("the rule", () => {
  test("a whole-message yes agrees with the recommendation, a whole-message no rejects all", () => {
    expect(ruleLabel("Yes!", "Ship it (Recommended)")).toBe("recommended");
    expect(ruleLabel("go ahead pls", "Ship it (Recommended)")).toBe("recommended");
    expect(ruleLabel("none of these", null)).toBe("rejects-all");
    expect(ruleLabel("Nope.", "Ship it (Recommended)")).toBe("rejects-all");
  });

  test("anything longer, or a yes with nothing recommended, goes to the judge", () => {
    expect(ruleLabel("yes", null)).toBeNull();
    expect(ruleLabel("yes but tomorrow", "Ship it (Recommended)")).toBeNull();
    expect(ruleLabel("who said no parallel runs?", "Ship it (Recommended)")).toBeNull();
  });
});

describe("sorting an answered call", () => {
  test("options picked are left alone; own words are labelled now; no answer or a message instead waits", () => {
    const sorted = sortAnswers("toolu_1", {
      questions: ["Q1", "Q2", "Q3", "Q4", "Q5"].map((question) => ({
        question,
        options: OPTIONS,
      })),
      answers: {
        Q1: "Wait",
        Q2: "Ship it (Recommended), Wait",
        Q3: "my own way",
        Q5: "[User did not answer this question — they sent a message instead.]",
      },
    });

    expect(sorted.ownWords.map((q) => [q.index, q.words, q.source])).toEqual([
      [2, "my own way", "answer"],
    ]);
    expect(sorted.unanswered.map((q) => q.index)).toEqual([3, 4]);
    expect(sorted.ownWords[0]).toMatchObject({
      toolUseId: "toolu_1",
      question: "Q3",
      options: ["Ship it (Recommended)", "Wait"],
      recommended: "Ship it (Recommended)",
    });
  });
});

describe("after a question is answered", () => {
  test("a plain no is labelled by the rule and spawns nothing", () => {
    const { spawned, deps } = fakeDeps();
    queueAnswerLabels(answered({ "Ship?": "no" }), deps);

    expect(spawned).toEqual([]);
    expect(labels()).toEqual([
      expect.objectContaining({
        session: "s1",
        toolUseId: "toolu_1",
        index: 0,
        label: "rejects-all",
        by: "rule",
        source: "answer",
      }),
    ]);
  });

  test("other own words go to the judge in a detached child; a picked option, another tool or no inference spawn nothing", () => {
    const { spawned, deps } = fakeDeps();
    queueAnswerLabels(answered({ "Ship?": "yes but tomorrow" }), deps);
    queueAnswerLabels(answered({ "Ship?": "Wait" }), deps);
    queueAnswerLabels({ ...answered({ "Ship?": "hmm" }), tool_name: "Bash" }, deps);
    queueAnswerLabels(answered({ "Ship?": "hmm" }), { ...deps, canInfer: () => false });

    expect(spawned).toHaveLength(1);
    expect(spawned[0].slice(0, 2)).toEqual(["--answer-label", "s1"]);
    expect(JSON.parse(Buffer.from(spawned[0][2], "base64").toString())).toMatchObject({
      words: "yes but tomorrow",
      source: "answer",
    });
    expect(labels()).toEqual([]);
  });

  test("a dismissed question is labelled from the next message in its session, once", () => {
    const { spawned, deps } = fakeDeps();
    queueAnswerLabels(answered({}), deps);
    labelPendingAnswers("no", "other-session", deps);
    expect(labels()).toEqual([]);

    labelPendingAnswers("no", "s1", deps);
    labelPendingAnswers("no", "s1", deps);

    expect(spawned).toEqual([]);
    expect(labels()).toEqual([
      expect.objectContaining({
        label: "rejects-all",
        by: "rule",
        source: "next-prompt",
      }),
    ]);
    expect(
      readdirSync(paths.state()).filter((f) => f.startsWith("answer-label"))
    ).toEqual([]);
  });

  test("a call with no answers at all waits for the next message too", () => {
    const { deps } = fakeDeps();
    const { answers: _, ...input } = answered({}).tool_input;
    queueAnswerLabels({ ...answered({}), tool_input: input }, deps);
    labelPendingAnswers("neither", "s1", deps);

    expect(labels()).toEqual([expect.objectContaining({ label: "rejects-all" })]);
  });

  test("an option followed by own words is own words", () => {
    const { spawned, deps } = fakeDeps();
    queueAnswerLabels(answered({ "Ship?": "Ship it (Recommended), but tomorrow" }), deps);

    expect(spawned).toHaveLength(1);
  });

  test("a pending file that is not JSON labels nothing and is cleared", () => {
    const { spawned, deps } = fakeDeps();
    writeFileSync(resolve(paths.state(), "answer-label-pending-s1.json"), "{ half");
    labelPendingAnswers("no", "s1", deps);

    expect([spawned, labels()]).toEqual([[], []]);
    expect(existsSync(resolve(paths.state(), "answer-label-pending-s1.json"))).toBe(
      false
    );
  });

  test("a session id never reaches outside the state folder", () => {
    queueAnswerLabels({ ...answered({}), session_id: "../x" }, fakeDeps().deps);

    expect(
      readdirSync(paths.state()).filter((f) => f.startsWith("answer-label"))
    ).toEqual(["answer-label-pending-___x.json"]);
  });

  test("a call with every question answered from the options leaves nothing pending", () => {
    queueAnswerLabels(answered({ "Ship?": "Wait" }), fakeDeps().deps);

    expect(existsSync(resolve(paths.state(), "answer-label-pending-s1.json"))).toBe(
      false
    );
  });
});

describe("the eval", () => {
  const config = async () =>
    Bun.YAML.parse(
      await Bun.file(
        resolve(import.meta.dir, "../eval/answer-label/promptfoo.yaml")
      ).text()
    ) as { prompts: { raw: string }[]; tests: { vars: { expect: string } }[] };

  test("sends the user message labelUser builds", async () => {
    const raw = (await config()).prompts[0].raw;
    const asked = {
      toolUseId: "t",
      index: 0,
      question: "Ship?",
      options: ["Yes (Recommended)", "No"],
      recommended: "Yes (Recommended)",
      words: "maybe",
      source: "answer" as const,
    };
    const filled = raw
      .replace("{{question}}", "Ship?")
      .replace("{{options}}", "1. Yes (Recommended)\n2. No")
      .replace("{{words}}", "maybe");

    expect(filled.trimEnd()).toBe(labelUser(asked));
  });

  test("covers every label with only labels the prompt knows", async () => {
    const expected = new Set((await config()).tests.map((t) => t.vars.expect));

    expect([...expected].sort()).toEqual([...labelSchema().properties.label.enum].sort());
  });
});

describe("the judge", () => {
  const asked = {
    toolUseId: "toolu_1",
    index: 0,
    question: "Ship?",
    options: ["Ship it (Recommended)", "Wait"],
    recommended: "Ship it (Recommended)",
    words: "what does shipping mean here?",
    source: "answer" as const,
  };

  test("its verdict lands in bronze as the label, by the judge", async () => {
    const infer = (async () => ({
      success: true,
      output: '{"label":"asks-back"}',
    })) as unknown as typeof inference;
    await judgeAnswer(asked, "s1", { infer });

    expect(labels()).toEqual([
      expect.objectContaining({ label: "asks-back", by: "judge", toolUseId: "toolu_1" }),
    ]);
    expect(eventsSince("judge_call", new Date(0))).toEqual([
      expect.objectContaining({ caller: "answer-label", route: "fallback" }),
    ]);
  });

  test("a failed or unreadable verdict records no label", async () => {
    const infer = (async () => ({
      success: true,
      output: "maybe",
    })) as unknown as typeof inference;
    await judgeAnswer(asked, "s1", { infer });

    expect(labels()).toEqual([]);
  });

  test("System One's choice wins when it answered, the fallback's JSON otherwise", () => {
    expect(
      labelOf({
        success: true,
        route: "system-one",
        answers: { label: { choice: "unrelated" } },
      })
    ).toBe("unrelated");
    expect(
      labelOf({
        success: true,
        route: "fallback",
        fallbackOutput: '{"label":"recommended"}',
      })
    ).toBe("recommended");
    expect(parseAnswerLabel('{"label":"maybe"}')).toBeNull();
    expect(parseAnswerLabel("not json")).toBeNull();
  });
});
