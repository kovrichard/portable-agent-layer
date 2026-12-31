import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { advisorCallingRule } from "../src/context/advisor-rule";
import { buildSystemReminder } from "../src/context/context";
import { reload } from "../src/core/settings";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const HOME = testHome(import.meta.file);
const HEADING = "## Advisor";

function withAdvisor(advisor: Record<string, string>): void {
  writeFileSync(resolve(HOME, "settings.json"), JSON.stringify({ advisor }));
  reload();
}

beforeEach(() => {
  process.env.PAL_HOME = HOME;
  process.env.PAL_AGENT = "claude";
  removeOnceReleased(HOME);
  mkdirSync(HOME, { recursive: true });
  reload();
});

describe("the advisor calling rule", () => {
  test("is absent while the advisor is off", () => {
    expect(advisorCallingRule("claude")).toBe("");
    expect(buildSystemReminder({ agent: "claude" })).not.toContain(HEADING);
  });

  test("is in the session reminder and the post-compaction one once it is on", () => {
    withAdvisor({ claude: "flagship" });

    expect(buildSystemReminder({ agent: "claude" })).toContain(HEADING);
    expect(buildSystemReminder({ agent: "claude", lean: true })).toContain(HEADING);
    expect(advisorCallingRule("claude")).toContain("timeout of 330000 ms");
  });

  test("quotes no price, since a call's cost depends on the model and the session", () => {
    withAdvisor({ claude: "flagship" });

    expect(advisorCallingRule("claude")).not.toMatch(/USD|\$\d|costs/);
  });

  test("stays out of agents the advisor cannot read yet, even on their own setting", () => {
    withAdvisor({ claude: "flagship", cursor: "flagship" });

    expect(advisorCallingRule("cursor")).toBe("");
    process.env.PAL_AGENT = "antigravity";
    expect(buildSystemReminder({ agent: "claude" })).not.toContain(HEADING);
  });
});
