import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { reload } from "../src/core/settings";
import {
  type AdvisorChoice,
  advisorChoice,
  advisorResolution,
  pinnedAdvisorModel,
} from "../src/inference/advisor-model";
import { buildClaudeArgs } from "../src/inference/inference-agents";
import { modelFor } from "../src/inference/inference-types";
import { inferenceModel } from "../src/inference/models";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const HOME = testHome(import.meta.file);

function withAdvisor(advisor: Record<string, string>): void {
  writeFileSync(resolve(HOME, "settings.json"), JSON.stringify({ advisor }));
  reload();
}

beforeEach(() => {
  process.env.PAL_HOME = HOME;
  removeOnceReleased(HOME);
  mkdirSync(HOME, { recursive: true });
  reload();
});

describe("advisorChoice", () => {
  test.each<[unknown, AdvisorChoice]>([
    [undefined, { off: true }],
    ["", { off: true }],
    ["off", { off: true }],
    ["OFF", { off: true }],
    ["Flagship", { tier: "flagship" }],
    [3, { off: true }],
    [" flagship ", { tier: "flagship" }],
    ["small", { tier: "small" }],
    ["claude-fable-5-2", { model: "claude-fable-5-2" }],
  ])("%p reads as %p", (value, choice) => {
    expect(advisorChoice("claude", value)).toEqual(choice);
  });

  test("an agent with no entry is off", () => {
    withAdvisor({ codex: "flagship" });

    expect(advisorChoice("claude")).toEqual({ off: true });
    expect(advisorChoice("codex")).toEqual({ tier: "flagship" });
  });
});

describe("a pinned model id", () => {
  test("replaces the tier's model for the advisor on claude, and nowhere else", () => {
    withAdvisor({ claude: "claude-pinned-1" });
    const advisor = { user: "x", tier: "flagship" as const, caller: "advisor" };

    expect(modelFor("claude-spawn", advisor)).toBe("claude-pinned-1");
    expect(buildClaudeArgs(advisor)).toContain("claude-pinned-1");
    expect(modelFor("claude-spawn", { ...advisor, caller: "rating" })).toBe(
      inferenceModel("claude-spawn", "flagship")
    );
    expect(pinnedAdvisorModel("codex-spawn", "advisor")).toBeUndefined();
  });

  test("a tier is not a pin", () => {
    withAdvisor({ claude: "large" });

    expect(pinnedAdvisorModel("claude-spawn", "advisor")).toBeUndefined();
  });
});

describe("advisorResolution", () => {
  test("shows off, a tier's model, or a pin", () => {
    expect(advisorResolution("claude")).toBe("off");
    withAdvisor({ claude: "flagship" });
    expect(advisorResolution("claude")).toBe(
      `flagship → ${inferenceModel("claude-spawn", "flagship")}`
    );
    withAdvisor({ claude: "claude-pinned-1" });
    expect(advisorResolution("claude")).toBe("claude-pinned-1 (pinned)");
  });
});
