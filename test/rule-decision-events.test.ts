import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { eventsSince } from "../src/bronze/events";
import {
  legacyOpinionsPath,
  markLegacyOpinionsReviewed,
} from "../src/cli/legacy-opinions";
import {
  addDraft,
  addOpinion,
  type DraftInput,
  decideRule,
  retireRule,
} from "../src/opinions/adaptation-rules";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

const draft: DraftInput = {
  when: "The user proposes a design and asks for an opinion",
  trigger: { side: "prompt", pattern: "what do you think" },
  steering: "Give a verdict; when you disagree, give an alternative.",
  evidence: ["The user had to ask for an alternative twice."],
};

const decisions = () =>
  eventsSince("rule_decision", new Date(0)).map((e) => [e.rule, e.decision]);

describe("every rule decision is an event in bronze", () => {
  test("approving a draft records the rule and the decision", () => {
    const { id } = addDraft(draft);

    decideRule(id, "approved");

    expect(decisions()).toEqual([[id, "approved"]]);
  });

  test("denying a draft records it", () => {
    const { id } = addDraft(draft);

    decideRule(id, "denied");

    expect(decisions()).toEqual([[id, "denied"]]);
  });

  test("keeping a draft as an opinion records it", () => {
    const { id } = addDraft({ ...draft, trigger: undefined, kind: "no-verdict" });

    decideRule(id, "opinion");

    expect(decisions()).toEqual([[id, "opinion"]]);
  });

  test("retiring an approved rule records it", () => {
    const { id } = addDraft(draft);
    decideRule(id, "approved");

    retireRule(id);

    expect(decisions()).toEqual([
      [id, "approved"],
      [id, "retired"],
    ]);
  });

  test("an opinion written by hand records it", () => {
    const result = addOpinion({
      when: "Designing a system",
      steering: "Treat the current setup as a choice, not a constraint.",
      kind: "status-quo-bias",
      evidence: [],
    });

    expect(result.ok && decisions()).toEqual([[result.ok && result.rule.id, "added"]]);
  });

  test("a refused decision records nothing", () => {
    const { id } = addDraft(draft);
    decideRule(id, "approved");

    decideRule(id, "denied");
    retireRule("missing");

    expect(decisions()).toEqual([[id, "approved"]]);
  });

  test("setting the legacy opinions aside records it", () => {
    mkdirSync(dirname(legacyOpinionsPath()), { recursive: true });
    writeFileSync(legacyOpinionsPath(), JSON.stringify({ opinions: [] }));

    markLegacyOpinionsReviewed();
    markLegacyOpinionsReviewed();

    expect(decisions()).toEqual([["legacy-opinions", "reviewed"]]);
  });
});
