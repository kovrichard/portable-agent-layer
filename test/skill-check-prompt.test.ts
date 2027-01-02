import { describe, expect, test } from "bun:test";
import { evidenceIn, type Step } from "../src/context/skill-check-evidence";
import {
  readVerdict,
  type SkillUseTold,
  skillCheckRequest,
  stretchText,
} from "../src/context/skill-check-prompt";

const call = (input: string, failure: string | null = null): Step => ({
  kind: "call",
  turn: 0,
  tool: "Bash",
  input,
  failure,
});

const STEPS: Step[] = [
  call("pal cli pages push", "error: unknown command 'push'"),
  { kind: "user", turn: 1, text: "Did it go out?", reaction: "follow-up" },
  { kind: "agent", turn: 1, text: "Not yet: push is gone, so I used publish." },
];
const SKILL = "# Pages\n\n1. Build it.\n2. Run `pal cli pages push`.\n";

const told = (steps = STEPS): SkillUseTold => ({
  skill: "pages",
  skillText: SKILL,
  request: "put the page online",
  steps,
  evidence: evidenceIn(SKILL, steps),
});

const answer = (more: Record<string, unknown> = {}) =>
  JSON.stringify({
    followed: "partly",
    useful: "yes",
    cause: "skill",
    step: "2. Run pal cli pages push",
    quote: "error: unknown command 'push'",
    suggestion: "Replace push with publish in step 2.",
    ...more,
  });

describe("the session as the model reads it", () => {
  test("says who spoke, what ran and why a call failed", () => {
    expect(stretchText(STEPS).split("\n")).toEqual([
      "CALL FAILED, Bash: pal cli pages push → error: unknown command 'push'",
      "USER: Did it go out?",
      "AGENT: Not yet: push is gone, so I used publish.",
    ]);
  });

  test("tells a long run of calls that worked by its ends", () => {
    const quiet = Array.from({ length: 40 }, (_, i) => call(`ls ${i}`));

    expect(stretchText([...quiet, STEPS[1]]).split("\n")).toEqual([
      "CALL ok, Bash: ls 0",
      "[38 more calls, all ok]",
      "CALL ok, Bash: ls 39",
      "USER: Did it go out?",
    ]);
  });

  test("stays bounded, and keeps both its ends", () => {
    const long = Array.from({ length: 400 }, (_, i) =>
      call(`step ${i} ${"x".repeat(250)}`, "Exit code 1")
    );
    const text = stretchText(long);

    expect(text.length).toBeLessThan(25_000);
    expect(text).toContain("step 0 ");
    expect(text).toContain("step 399 ");
    expect(text).toMatch(/\[\d+ lines left out\]/);
  });

  test("the request holds the skill, what the user had asked and the counts", () => {
    const { user, tier, caller } = skillCheckRequest(told());

    expect(user).toContain("2. Run `pal cli pages push`.");
    expect(user).toContain("USER, before the load: put the page online");
    expect(user).toContain("commands the skill names that are not there: 1");
    expect([tier, caller]).toEqual(["medium", "skill-check"]);
  });
});

describe("what of an answer counts", () => {
  test("a fault of the skill with its line and its proof, whatever the quotes around them", () => {
    expect(readVerdict(answer(), told())).toMatchObject({
      kept: { cause: "skill", suggestion: "Replace push with publish in step 2." },
    });
  });

  test("a quote the session does not hold throws it away", () => {
    const made = answer({ quote: "permission denied" });

    expect(readVerdict(made, told())).toMatchObject({ refused: "quote" });
    expect(readVerdict(answer({ quote: "" }), told())).toMatchObject({
      refused: "quote",
    });
  });

  test("a step the skill does not have throws it away", () => {
    const made = answer({ step: "3. Tell the team" });

    expect(readVerdict(made, told())).toMatchObject({ refused: "step" });
  });

  test("trouble that is not the skill's never carries a change", () => {
    const agents = answer({ cause: "agent", step: "", quote: "" });

    expect(readVerdict(agents, told())).toMatchObject({
      kept: { cause: "agent", suggestion: "" },
    });
  });

  test("a made-up proof throws away any verdict that gives one", () => {
    const made = answer({ cause: "agent", step: "", quote: "permission denied" });

    expect(readVerdict(made, told())).toMatchObject({ refused: "quote" });
  });

  test("without trouble nothing is kept but the answers", () => {
    const fine = answer({ followed: "yes", cause: "none" });

    expect(readVerdict(fine, told())).toMatchObject({
      kept: { followed: "yes", step: "", quote: "", suggestion: "" },
    });
  });

  test("no JSON and an answer outside its choices are unreadable", () => {
    expect(readVerdict("sorry", told())).toEqual({ refused: "unreadable", said: null });
    expect(readVerdict(answer({ useful: "very" }), told())).toMatchObject({
      refused: "unreadable",
    });
  });
});
