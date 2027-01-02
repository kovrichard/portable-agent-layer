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
  decideRule,
  retireRule,
} from "../src/opinions/adaptation-rules";
import { draftInput } from "./lib/rules";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

const draft = draftInput();

const recorded = () => eventsSince("rule_decision", new Date(0));
const decisions = () => recorded().map((e) => [e.rule, e.decision]);

describe("every rule decision is an event in bronze", () => {
  test("approving a draft records the rule, the decision and where it applies", () => {
    const everywhere = addDraft(draft);
    const inShop = addDraft({ ...draft, project: "shop" });

    decideRule(everywhere.id, "approved");
    decideRule(inShop.id, "approved");

    expect(recorded().map((e) => [e.rule, e.decision, e.scope])).toEqual([
      [everywhere.id, "approved", null],
      [inShop.id, "approved", "shop"],
    ]);
  });

  test("denying a draft records it", () => {
    const { id } = addDraft(draft);

    decideRule(id, "denied");

    expect(decisions()).toEqual([[id, "denied"]]);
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

    expect(decisions()).toEqual([[result.rule.id, "added"]]);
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
