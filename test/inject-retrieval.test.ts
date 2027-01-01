import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { scopeOf } from "../src/progress/progress-tree";
import { clearRun, newRun, readRun, writeRun } from "../src/safety/run-mode";
import { answerGitAsNotACheckout } from "./lib/fake-git";
import {
  captureStdout,
  injectRetrievalHome,
  loadHandlers,
  setSettings,
} from "./lib/inject-retrieval-fixture";

const TEST_HOME = injectRetrievalHome(import.meta.file);
answerGitAsNotACheckout(import.meta.path);

function seedCapture(slug: string, ctx: string, principle: string) {
  const dir = resolve(TEST_HOME, "memory", "learning", "failures", "2026", "04", slug);
  mkdirSync(dir, { recursive: true });
  const fm = [
    "---",
    "rating: 3",
    `context: "${ctx}"`,
    `principle: "${principle}"`,
    `ts: ${new Date(Date.now() - 86_400_000).toISOString()}`,
    `slug: ${slug}`,
    "---",
    "",
  ].join("\n");
  writeFileSync(resolve(dir, "capture.md"), fm);
}

function seedSkillIndex() {
  mkdirSync(resolve(TEST_HOME, "cache"), { recursive: true });
  writeFileSync(
    resolve(TEST_HOME, "cache", "skill-index.json"),
    JSON.stringify({
      skills: {
        presentation: {
          name: "presentation",
          description: "Build branded HTML presentations.",
          triggers: ["slide deck"],
        },
      },
    })
  );
}

function enableDebugLogging() {
  mkdirSync(resolve(TEST_HOME, "memory", "state"), { recursive: true });
  writeFileSync(resolve(TEST_HOME, "memory", "state", "debug-enabled"), "");
}

function readDebugLog(): string {
  const path = resolve(TEST_HOME, "debug", "debug.log");

  return existsSync(path) ? readFileSync(path, "utf-8") : "";
}

function blockFor(ms: number): string {
  const end = performance.now() + ms;

  while (performance.now() < end) {
    /* occupy the thread so no timer can interleave */
  }

  return "completed";
}

describe("injectPromptContext handler", () => {
  // The wall clock and the repo state ride on every prompt by design, so these cases
  // silence them to keep asserting what they are about: whether retrieval and skills emit.
  const everyPromptOff = { wallClock: false, repoState: false };

  beforeEach(async () => {
    await setSettings({ dynamicContext: everyPromptOff });
    writeFileSync(resolve(TEST_HOME, "memory", "schedules.json"), "[]");
    clearRun(scopeOf(process.cwd()));
  });

  test("a due reminder rides along once the user opts in", async () => {
    await setSettings({ dynamicContext: { ...everyPromptOff, dueReminders: true } });
    const { injectPromptContext } = await loadHandlers();
    const out = await captureStdout(() => injectPromptContext("anything goes here"));
    expect(out).toContain("/pal-analyze");
  });

  test("a due scheduled prompt rides on a user prompt, not on a task notification", async () => {
    writeFileSync(
      resolve(TEST_HOME, "memory", "schedules.json"),
      JSON.stringify([
        {
          id: "always",
          scope: "user",
          from: "00:00",
          to: null,
          days: null,
          repeat: "every-prompt",
          text: "suggest night tasks",
        },
      ])
    );
    const { injectPromptContext } = await loadHandlers();
    const notified = await captureStdout(() =>
      injectPromptContext("<task-notification>done</task-notification>")
    );
    const prompted = await captureStdout(() => injectPromptContext("anything goes here"));
    expect(notified).not.toContain("suggest night tasks");
    expect(prompted).toContain("(00:00–24:00, user) suggest night tasks");
  });

  test("a finished background task is not the user writing, so it neither ends a run nor speaks for them", async () => {
    const scope = scopeOf(process.cwd());
    const startedAt = new Date(Date.now() - 3_600_000);
    const notify = async () => {
      const { injectPromptContext } = await loadHandlers();

      return captureStdout(() =>
        injectPromptContext("<task-notification>done</task-notification>")
      );
    };
    const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

    writeRun(newRun({ kind: "unattended", scope, until: inMinutes(30), now: startedAt }));
    expect(await notify()).not.toContain("the user just wrote");

    writeRun(newRun({ kind: "minimum", scope, until: inMinutes(-1), now: startedAt }));
    await notify();
    expect(readRun(scope)).not.toBeNull();

    const { injectPromptContext } = await loadHandlers();
    await captureStdout(() => injectPromptContext("how far are you?"));
    expect(readRun(scope)).toBeNull();
  });

  test("the wall clock rides along even when nothing else matches", async () => {
    await setSettings({ dynamicContext: { repoState: false } });
    const { injectPromptContext } = await loadHandlers();
    const out = await captureStdout(() => injectPromptContext("anything goes here"));
    expect(out).toContain("Now: ");
    expect(out.trim().split("\n")).toHaveLength(1);
  });

  test("emits empty when prompt is empty", async () => {
    const { injectPromptContext } = await loadHandlers();
    const out = await captureStdout(() => injectPromptContext(""));
    expect(out).toBe("");
  });

  test("emits empty when nothing matches", async () => {
    const { injectPromptContext } = await loadHandlers();
    const out = await captureStdout(() => injectPromptContext("anything goes here"));
    expect(out).toBe("");
  });

  test("a failure capture matching the prompt is not injected as a prior lesson", async () => {
    seedCapture(
      "20260415-100000_db-mock",
      "Mocked database hid a migration bug",
      "Never mock the database in integration tests"
    );
    const { injectPromptContext } = await loadHandlers();
    const out = await captureStdout(() =>
      injectPromptContext("should I mock the database in this integration test")
    );
    expect(out).not.toContain("Relevant prior lessons");
    expect(out).not.toContain("Never mock the database");
  });

  test("merges a skill trigger match into the injection", async () => {
    seedSkillIndex();
    const { injectPromptContext } = await loadHandlers();
    const out = await captureStdout(() =>
      injectPromptContext("put together a slide deck for friday")
    );
    expect(out).toContain("Potential matching skills");
    expect(out).toContain("presentation");
  });

  test("logs the skill hint under the prompt's session", async () => {
    seedSkillIndex();
    const { injectPromptContext } = await loadHandlers();
    await captureStdout(() =>
      injectPromptContext("a slide deck please", "hinted-session")
    );
    const { skillHintsSince } = await import("../src/silver/skill-hints");

    expect(
      skillHintsSince(null)
        .filter((h) => h.session === "hinted-session")
        .map((h) => h.skill)
    ).toEqual(["presentation"]);
  });

  test("emits empty when the prompt hits no skill trigger", async () => {
    seedSkillIndex();
    const { injectPromptContext } = await loadHandlers();
    const out = await captureStdout(() =>
      injectPromptContext("rename the column in that table")
    );
    expect(out).toBe("");
  });

  test("a subagent's hand-back matches no rule, lesson, skill or self-check", async () => {
    const { addDraft, decideRule } = await import("../src/opinions/adaptation-rules");
    const rule = addDraft({
      when: "The user reports a broken build",
      trigger: { side: "prompt", pattern: "build is broken" },
      steering: "Read the failing output first.",
      evidence: [],
    });
    decideRule(rule.id, "approved");
    seedSkillIndex();
    seedCapture(
      "20260415-100000_db-mock",
      "Mocked database hid a migration bug",
      "Never mock the database in integration tests"
    );
    const { injectPromptContext } = await loadHandlers();
    const handBack =
      '<agent-message from="a1">\n[Subagent hand-back] The build is broken and tests are failing; should I mock the database in this integration test? Also a slide deck.\n</agent-message>';

    const out = await captureStdout(() => injectPromptContext(handBack));

    expect(out).toBe("");
  });

  test("merges steering into the injection when the prompt matches (empty corpus)", async () => {
    // No corpus seeded → retrieval is null; steering must still reach stdout.
    const { injectPromptContext } = await loadHandlers();
    const out = await captureStdout(() =>
      injectPromptContext("the build is broken and tests are failing")
    );
    expect(out).toContain("<system-reminder>");
    expect(out).toContain("Debugging something?");
  });
});

describe("tier-2 context sources", () => {
  test("the failures digest is not a semi-static source", async () => {
    const { getSemiStaticSources } = await import("../src/context/semi-static");
    const slugs = getSemiStaticSources().map((s) => s.slug);
    expect(slugs).not.toContain("failures");
  });
});

describe("withinBudget", () => {
  test("returns the value produced by the work", async () => {
    const { withinBudget } = await loadHandlers();
    expect(withinBudget(() => "value", 250)).toBe("value");
  });

  test("returns null when the work throws", async () => {
    const { withinBudget } = await loadHandlers();
    expect(
      withinBudget(() => {
        throw new Error("boom");
      }, 250)
    ).toBeNull();
  });

  test("returns the result of work that overruns the budget", async () => {
    // Regression guard: a timer cannot preempt synchronous work, so an overrun must
    // still yield its value. A racing setTimeout would discard it and return null.
    const { withinBudget } = await loadHandlers();
    expect(withinBudget(() => blockFor(60), 10)).toBe("completed");
  });

  test("logs an over-budget line when the work overruns", async () => {
    enableDebugLogging();
    const before = readDebugLog();
    const { withinBudget } = await loadHandlers();
    withinBudget(() => blockFor(60), 10);
    const added = readDebugLog().slice(before.length);
    expect(added).toContain("inject-retrieval: over budget:");
    expect(added).toMatch(/over budget: \d+ms > 10ms/);
  });

  test("logs nothing when the work stays within budget", async () => {
    enableDebugLogging();
    const before = readDebugLog();
    const { withinBudget } = await loadHandlers();
    withinBudget(() => "fast", 250);
    expect(readDebugLog().slice(before.length)).not.toContain("over budget");
  });
});
