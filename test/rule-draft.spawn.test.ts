import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { delimiter, resolve } from "node:path";
import { appendEvent, eventsSince, eventTextMonths } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { draftRuleWhenDue } from "../src/hooks/handlers/rule-draft";
import {
  addDraft,
  addOpinion,
  decideRule,
  readRules,
  waitingDrafts,
} from "../src/opinions/adaptation-rules";
import { appendTurn } from "../src/opinions/adaptation-turns";
import { CORRECTION_KINDS_VERSION } from "../src/opinions/correction-kind";
import { renameProject } from "../src/progress/project-rename";
import { deleteProject, writeProject } from "../src/progress/projects";
import { claudeReplying, writeFakeBin } from "./fixtures/fake-bin";
import { fakeProject } from "./lib/projects-lib-fixture";
import { draftInput, earlierRule } from "./lib/rules";
import { modelHome } from "./lib/shadow-judgments";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const RATING = resolve(import.meta.dir, "../src/hooks/handlers/rating.ts");
const KIND = "unverified-claim";

const answer = (over: Record<string, unknown> = {}) => ({
  reason: "Each claims a run that never happened.",
  answer: "rule",
  when: "Reporting a test result",
  steering: "Quote the run.",
  cites: Array.from({ length: 12 }, (_, n) => n + 1),
  ...over,
});

let home: string;
let started: number;

/** Replaces the `claude` that `modelHome` put first on the PATH. */
function claudeIs(logic: string): void {
  writeFakeBin(process.env.PATH?.split(delimiter)[0] ?? "", "claude", logic);
}

/** A home whose `claude` gives this answer, or fails, and keeps what it was asked. */
function start(reply: Record<string, unknown> | null = answer()): void {
  home = modelHome(import.meta.file, undefined);
  started = Date.now() - 3_600_000;

  if (!reply) return;
  const keepsPrompt = `await Bun.write(${JSON.stringify(asked())}, await Bun.stdin.text());\n`;
  claudeIs(keepsPrompt + claudeReplying(JSON.stringify(JSON.stringify(reply))));
}

const asked = () => resolve(home, "asked.txt");

beforeEach(() => start());

interface Seeded {
  kind?: string;
  project?: string | null;
  from?: number;
}

/** Corrections one second apart, each in a session of its own, in one project or none. */
function correct(
  count: number,
  { kind = KIND, project = null, from = 0 }: Seeded = {}
): void {
  for (let n = from; n < from + count; n++) {
    const at = new Date(started + n * 1000);
    appendEvent(
      "turn",
      {},
      {
        ts: new Date(at.getTime() + 4).toISOString(),
        session: `${kind}${n}`,
        project,
      }
    );
    appendTurn(
      {
        session: `${kind}${n}`,
        message: `message ${n}`,
        replyEnd: `reply ${n}`,
        reaction: "corrected",
        issue: "claimed tests pass",
        confirmed: true,
        correctionKind: {
          kind,
          suggested: "",
          description: "",
          version: CORRECTION_KINDS_VERSION,
        },
      },
      at
    );
  }
}

const register = (name: string) =>
  writeProject(fakeProject({ name, path: undefined, remote: "r" }));

const all = (type: "rule_draft" | "inference_call") => eventsSince(type, new Date(0));
const calls = () => all("inference_call").map((e) => [e.caller, e.tier]);
const looks = () => all("rule_draft").map((e) => [e.kind, e.outcome, e.rule ?? null]);

describe("what a correction costs", () => {
  test("no model call until its kind reaches its number, then one", async () => {
    correct(19);
    await draftRuleWhenDue("s1");
    expect(calls()).toEqual([]);
    correct(1, { from: 19 });
    await draftRuleWhenDue("s1");

    expect(calls()).toEqual([["rule-drafter", "medium"]]);
    const [{ id }] = waitingDrafts();
    expect(looks()).toEqual([[KIND, "drafted", id]]);
    expect(all("rule_draft")[0]).toMatchObject({
      session: "s1",
      counted: 20,
      number: 20,
    });
  });

  test("no call while a draft waits for the user, and the count goes on meanwhile", async () => {
    const { id } = addDraft(draftInput({ kind: "no-verdict" }));
    correct(20);
    await draftRuleWhenDue();
    expect(calls()).toEqual([]);
    decideRule(id, "denied");
    await draftRuleWhenDue();

    expect(looks()).toEqual([[KIND, "drafted", expect.any(String)]]);
  });

  test("a draft of an earlier PAL does not hold the next one back", async () => {
    const old = earlierRule({ status: "draft" });
    correct(20);
    await draftRuleWhenDue();

    expect(looks()).toHaveLength(1);
    expect(waitingDrafts().map((draft) => draft.id)).not.toContain(old.id);
  });

  test("nothing is drafted while the rules from corrections are switched off", async () => {
    writeFileSync(
      resolve(home, "memory", "pal-settings.json"),
      JSON.stringify({ dynamicContext: { adaptationRules: false } })
    );
    reload();
    correct(20);
    await draftRuleWhenDue();

    expect(calls()).toEqual([]);
  });

  test.each([
    ["no rule", answer({ answer: "not-mistakes", cites: [] }), "not-mistakes"],
    ["too few cited", answer({ cites: [1, 2, 3] }), "nothing-shared"],
    ["an empty rule", answer({ steering: "" }), "unusable"],
    ["a failed call", null, "failed"],
  ])("%s drafts nothing and starts the count again", async (_, reply, outcome) => {
    start(reply);
    correct(20);
    await draftRuleWhenDue();
    correct(19, { from: 20 });
    await draftRuleWhenDue();

    expect(readRules()).toEqual([]);
    expect(looks()).toEqual([[KIND, outcome, null]]);
    expect(calls()).toHaveLength(1);
  });

  test("the answer itself is kept in the event text", async () => {
    correct(20);
    await draftRuleWhenDue();
    const [month] = eventTextMonths();
    const texts = readFileSync(month.file, "utf-8").trim().split("\n");

    expect(
      texts.map((line) => JSON.parse(line)).filter((t) => t.type === "rule_draft")
    ).toEqual([expect.objectContaining({ answer: JSON.stringify(answer()) })]);
  });

  test("a draft another session made in the meantime is not doubled", async () => {
    correct(20);
    await Promise.all([draftRuleWhenDue("a"), draftRuleWhenDue("b")]);

    expect(waitingDrafts()).toHaveLength(1);
    expect(
      looks()
        .map(([, outcome]) => outcome)
        .sort()
    ).toEqual(["drafted", "overtaken"]);
  });
});

describe("what the draft says", () => {
  test("the rule, its kind, its evidence and how much it covers", async () => {
    correct(25);
    await draftRuleWhenDue();

    expect(waitingDrafts()).toMatchObject([
      {
        when: "Reporting a test result",
        steering: "Quote the run.",
        kind: KIND,
        draftedFrom: { cited: 12, shown: 20 },
        evidence: [12, 13, 14, 15, 16].map((n) => `claimed tests pass: message ${n}`),
      },
    ]);
    expect(readFileSync(asked(), "utf-8")).not.toContain("message 4<");
    expect(readFileSync(asked(), "utf-8")).toContain("message 5<");
  });

  const scopeAfter = async () => {
    await draftRuleWhenDue();

    return waitingDrafts().map((r) => r.project ?? "everywhere");
  };

  test("applies in the one project all cited corrections come from", async () => {
    register("shop");
    register("blog");
    correct(12, { project: "shop" });
    correct(8, { project: "blog", from: 12 });

    expect(await scopeAfter()).toEqual(["shop"]);
  });

  test("applies everywhere when one cited correction is from elsewhere", async () => {
    register("shop");
    register("blog");
    correct(11, { project: "shop" });
    correct(9, { project: "blog", from: 11 });

    expect(await scopeAfter()).toEqual(["everywhere"]);
  });

  test("applies everywhere when one of them is from no project", async () => {
    register("shop");
    correct(11, { project: "shop" });
    correct(9, { from: 11 });

    expect(await scopeAfter()).toEqual(["everywhere"]);
  });

  test("names a renamed project as it is called now", async () => {
    register("old");
    correct(20, { project: "old" });
    renameProject("old", "new");

    expect(await scopeAfter()).toEqual(["new"]);
  });

  test("applies everywhere when the project is gone", async () => {
    register("shop");
    correct(20, { project: "shop" });
    deleteProject("shop");

    expect(await scopeAfter()).toEqual(["everywhere"]);
  });
});

describe("the rules the call sees", () => {
  test("are those that reach the corrections, never a set-aside draft", async () => {
    register("shop");
    register("blog");
    const rule = (when: string) => ({ when, steering: "Do it so.", evidence: [] });
    addOpinion(rule("Everywhere"));
    addOpinion(rule("In the shop"), ["shop"]);
    addOpinion(rule("In the blog"), ["blog"]);
    earlierRule({ when: "With a trigger" });
    earlierRule({ when: "Set aside", status: "draft" });
    earlierRule({ when: "Turned down", status: "denied" });
    correct(20, { project: "shop" });
    await draftRuleWhenDue();

    expect(readFileSync(asked(), "utf-8").split("The user's rules:\n")[1]).toBe(
      [
        "- in force: Everywhere: Do it so.",
        "- in force: In the shop: Do it so.",
        "- in force: With a trigger: Show the test output.",
        "- refused: Turned down: Show the test output.",
      ].join("\n")
    );
  });
});

test("the rating child drafts once the correction it just labelled is the one that was missing", async () => {
  const byPrompt = `(() => {
    const args = Bun.argv;
    const system = require("node:fs").readFileSync(args[args.indexOf("--system-prompt-file") + 1], "utf-8");
    if (system.startsWith("You read corrections")) return ${JSON.stringify(JSON.stringify(answer()))};
    if (system.includes("Name the kind of mistake")) return JSON.stringify({ kind: "${KIND}", suggested: "", description: "" });
    return JSON.stringify({ reaction: "corrected", issue: "Said CI was green" });
  })()`;
  claudeIs(claudeReplying(byPrompt));
  correct(19);
  const b64 = (text: string) => Buffer.from(text).toString("base64");
  const args = [
    "--sentiment",
    "s1",
    b64("ci is not green"),
    b64("CI is green."),
    new Date().toISOString(),
  ];
  await Bun.spawn(["bun", RATING, ...args], { stdout: "ignore", stderr: "ignore" })
    .exited;

  expect(waitingDrafts()).toHaveLength(1);
  expect(calls().filter(([caller]) => caller === "rule-drafter")).toHaveLength(1);
});
