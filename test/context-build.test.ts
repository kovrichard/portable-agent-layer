import { describe, expect, test } from "bun:test";
import { buildSystemReminder } from "../src/context/context";
import { scopeRules } from "../src/context/mode";
import { reload } from "../src/core/settings";
import { addOpinion } from "../src/opinions/adaptation-rules";
import { appendEvent } from "../src/progress/progress-tree";
import { appendProjectHistory } from "../src/progress/work-tracking";
import { readHealthNotice } from "../src/usage/health-cache";
import { freshPalHomeEachTest } from "./lib/context-build-fixture";
import { makeReactionAuditDue } from "./lib/reaction-samples";

const { write } = freshPalHomeEachTest(import.meta.file);

describe("buildSystemReminder", () => {
  test("opens with the doctor's notice and asks the model to pass it on", () => {
    write(
      "cache/health.json",
      JSON.stringify({ failing: 0, warnings: 3, notice: "2 data moves wait for you" })
    );

    const reminder = buildSystemReminder({ agent: "claude" });

    expect(reminder).toContain(
      "## PAL notice\n2 data moves wait for you. Tell the user once"
    );
  });

  test("carries no notice section when the doctor left none", () => {
    write("cache/health.json", JSON.stringify({ failing: 0, warnings: 3, notice: null }));

    expect(buildSystemReminder({ agent: "claude" })).not.toContain("PAL notice");
  });

  test("without a notice, the next section follows the scope rules directly", () => {
    write("cache/health.json", JSON.stringify({ failing: 0, warnings: 0, notice: null }));

    const reminder = buildSystemReminder({ agent: "claude" });

    expect(reminder).toMatch(/ UTC\n## Scope\n/);
    expect(reminder).toContain(`${scopeRules()}\n💡`);
  });

  function optInToDueReminders() {
    write(
      "memory/pal-settings.json",
      JSON.stringify({ dynamicContext: { dueReminders: true } })
    );
    reload();
  }

  const DUE = "## Reaction Rules Audit Due";

  test("leaves due reminders out until the user opts in", () => {
    makeReactionAuditDue();
    expect(buildSystemReminder({ agent: "cursor" })).not.toContain(DUE);
  });

  test("surfaces a due nudge at startup for an agent with no per-turn context", () => {
    makeReactionAuditDue();
    optInToDueReminders();
    const out = buildSystemReminder({ agent: "cursor" });

    expect(out).toContain(DUE);
    expect(out).toContain("/reaction-audit");
  });

  test("keeps the due nudge in every session until a reply passes it on", () => {
    makeReactionAuditDue();
    optInToDueReminders();
    expect(buildSystemReminder({ agent: "cursor" })).toContain(DUE);
    expect(buildSystemReminder({ agent: "cursor" })).toContain(DUE);
  });

  test("leaves due nudges to the per-turn context where the agent hears it", () => {
    makeReactionAuditDue();
    optInToDueReminders();
    expect(buildSystemReminder({ agent: "claude" })).not.toContain(DUE);
  });

  test("wraps content in a system-reminder with the current time", () => {
    const out = buildSystemReminder();

    expect(out.startsWith("<system-reminder>")).toBe(true);
    expect(out.trimEnd().endsWith("</system-reminder>")).toBe(true);
    expect(out).toMatch(/^Now: \w{3} \d{4}-\d\d-\d\d \d\d:\d\d \S+$/m);
  });

  test("includes approved opinions for Codex and leaves them to native loading elsewhere", () => {
    addOpinion({
      when: "Designing a system",
      steering: "Treat the setup as a choice.",
      kind: "status-quo-bias",
      evidence: [],
    });

    expect(buildSystemReminder({ agent: "codex" })).toContain(
      "- Designing a system: Treat the setup as a choice."
    );
    expect(buildSystemReminder({ agent: "claude" })).not.toContain("Designing a system");
    write(
      "memory/pal-settings.json",
      JSON.stringify({ dynamicContext: { opinions: false } })
    );
    reload();
    expect(buildSystemReminder({ agent: "codex" })).not.toContain("Designing a system");
  });

  test("leaves past sessions to the active projects list", () => {
    appendProjectHistory(process.cwd(), {
      date: "2026-09-30",
      title: "An earlier session here",
    });

    expect(buildSystemReminder()).not.toContain("An earlier session here");
  });

  test("says of another project what its last session worked on", () => {
    const today = new Date().toISOString();
    write(
      "work/projects/shop/ISA.md",
      `---\nname: "shop"\nstatus: "active"\ncreated: "${today}"\nupdated: "${today}"\n---\n\n## Goal\nSell.\n`
    );
    appendEvent("shop", "n1", "open", { title: "Coupon codes", parent: null });

    expect(buildSystemReminder()).toMatch(/- \*\*shop\*\* .* — last: Coupon codes/);
  });
});

describe("a handoff left by an earlier PAL", () => {
  test("no longer reaches the session, here or from another folder", () => {
    write(
      "memory/state/last-handoff.json",
      JSON.stringify({
        [process.cwd()]: {
          handoff: "the remaining work",
          title: "a previous session",
          status: "in-progress",
          timestamp: new Date().toISOString(),
        },
        "/elsewhere": {
          handoff: "someone else work",
          title: "t",
          status: "in-progress",
          timestamp: new Date().toISOString(),
        },
      })
    );

    const out = buildSystemReminder();
    expect(out).not.toContain("the remaining work");
    expect(out).not.toContain("someone else work");
  });
});

describe("readHealthNotice", () => {
  test("reads the doctor's notice", () => {
    write("cache/health.json", JSON.stringify({ notice: "1 data move waits for you" }));

    expect(readHealthNotice()).toBe("1 data move waits for you");
  });

  test.each([
    ["an empty notice", JSON.stringify({ notice: "" })],
    ["a notice that is not text", JSON.stringify({ notice: 42 })],
    ["a cache that is not JSON", "{ half"],
  ])("gives null for %s", (_, content) => {
    write("cache/health.json", content);

    expect(readHealthNotice()).toBeNull();
  });

  test("gives null when the doctor never ran", () => {
    expect(readHealthNotice()).toBeNull();
  });
});
