import { describe, expect, test } from "bun:test";
import { evidenceIn } from "../src/context/skill-check-evidence";
import {
  readVerdict,
  SAID_MAX,
  type SkillUseTold,
  STRETCH_MAX,
  skillCheckRequest,
  stretchText,
} from "../src/context/skill-check-prompt";
import type { Step } from "../src/context/skill-check-steps";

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

  test("tells a few calls that worked one by one", () => {
    const quiet = (count: number) =>
      stretchText(Array.from({ length: count }, (_, i) => call(`ls ${i}`))).split("\n");

    expect(quiet(3)).toEqual(
      ["ls 0", "ls 1", "ls 2"].map((ls) => `CALL ok, Bash: ${ls}`)
    );
    expect(quiet(4)).toContain("[2 more calls, all ok]");
  });

  test("shortens a long message in its middle, and puts any message on one line", () => {
    const said = (text: string) => stretchText([{ kind: "agent", turn: 0, text }]);
    const whole = "a".repeat(SAID_MAX);
    const [start, end] = said(`${whole}${"z".repeat(SAID_MAX)}`).split(" […] ");

    expect(said(whole)).toBe(`AGENT: ${whole}`);
    expect(start).toMatch(/^AGENT: a+$/);
    expect(end).toMatch(/^z+$/);
    expect(start.length + end.length).toBe("AGENT: ".length + SAID_MAX);
    expect(said("  first\n\n  then \n")).toBe("AGENT: first then");
  });

  test("leaves out no line while all fit, and says how many it left out", () => {
    const lineLength = 100;
    const said: Step = {
      kind: "agent",
      turn: 0,
      text: "x".repeat(lineLength - "AGENT: \n".length),
    };
    const fitting = STRETCH_MAX / lineLength;
    const linesOf = (count: number) =>
      stretchText(Array.from({ length: count }, () => said)).split("\n");
    const tooMany = linesOf(fitting + 60);
    const leftOut = Number(/\[(\d+) lines left out\]/.exec(tooMany.join("\n"))?.[1]);

    expect(linesOf(fitting)).toHaveLength(fitting);
    expect(linesOf(fitting).join("\n")).not.toContain("left out");
    expect(tooMany.length - 1 + leftOut).toBe(fitting + 60);
  });

  test("the request names what never ran, ten at most, and nothing when all ran", () => {
    const named = Array.from({ length: 12 }, (_, i) => `git step${i}`);
    const skill = named.map((command) => `\`${command}\``).join("\n");
    const neverRan = (ran: string[]) => {
      const evidence = evidenceIn(
        skill,
        ran.map((command) => call(command))
      );
      const { user } = skillCheckRequest({ ...told(), evidence });

      return user.split("\n").filter((line) => line.startsWith("never ran"));
    };

    expect(neverRan(["git step0"])).toEqual([
      `never ran: ${named.slice(1, 11).join("; ")}`,
    ]);
    expect(neverRan(named)).toEqual([]);
  });

  test("the request holds the skill, what the user had asked and the counts", () => {
    const { user, tier, caller } = skillCheckRequest(told());

    expect(user).toContain("2. Run `pal cli pages push`.");
    expect(user).toContain("USER, before the load: put the page online");
    expect(user).toContain("commands the skill names that are not there: 1");
    expect([tier, caller]).toEqual(["medium", "skill-check"]);
  });
});

describe("a skill the model cannot see whole", () => {
  const asked = (more: Partial<SkillUseTold>) =>
    skillCheckRequest({ ...told(), ...more }).user;

  test("says where a long one was cut, and how much is missing", () => {
    const user = asked({ skillText: `${"x".repeat(30_000)}LAST STEP` });

    expect(user).not.toContain("LAST STEP");
    expect(user).toContain(
      "[the last 9 characters are left out here; the agent had them]"
    );
    expect(asked({})).not.toContain("left out here");
  });

  test("names the files it does not show, and shows the ones the agent opened", () => {
    const user = asked({
      otherFiles: ["guide.md", "push.ts"],
      filesRead: [{ name: "guide.md", text: "Titles are short." }],
    });

    expect(user).toContain('<skill_file name="guide.md">');
    expect(user).toContain("Titles are short.");
    expect(user).toMatch(
      /you do not see them: never say .*\npush\.ts\n<\/files_not_shown>/
    );
  });

  test("shows three files at most and names the others, forty at most", () => {
    const names = Array.from({ length: 50 }, (_, i) => `part-${i}.md`);
    const filesRead = names.slice(0, 5).map((name) => ({ name, text: "Be brief." }));
    const user = asked({ otherFiles: names, filesRead });
    const unseen = /<files_not_shown>\n.*\n([\s\S]*)\n<\/files_not_shown>/.exec(
      user
    )?.[1];

    expect(user.match(/<skill_file /g)).toHaveLength(3);
    expect(unseen?.split("\n")).toEqual(names.slice(3, 43));
  });

  test("names every skill loaded for the same work", () => {
    expect(asked({ together: ["notes", "mail"] })).toContain(
      "for the same work as notes, mail;"
    );
  });

  test("a skill of one file, loaded alone, is asked about as the eval asked", () => {
    expect(asked({ otherFiles: [], filesRead: [], together: [] })).toBe(asked({}));
    expect(asked({})).toContain("</skill>\n\n<session>\n");
    expect(asked({})).toContain("[the agent loads the skill pages]\n");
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
      kept: { followed: "yes", step: "", quoted: null, suggestion: "" },
    });
  });

  test("words that stand in any session or skill prove nothing", () => {
    for (const quote of ["a", "push", "CALL ok", "USER: out?", "CALL FAILED, Bash: pal"])
      expect(readVerdict(answer({ quote }), told())).toMatchObject({ refused: "quote" });

    for (const step of ["e", "Pages", "`push`"])
      expect(readVerdict(answer({ step }), told())).toMatchObject({ refused: "step" });
  });

  test("and do not throw away a verdict that needs no proof", () => {
    const agents = answer({ cause: "agent", step: "Pages", quote: "AGENT: push" });

    expect(readVerdict(agents, told())).toMatchObject({
      kept: { cause: "agent", step: "", quoted: null },
    });
  });

  test("a quote with the speaker's name before it, or of a shortened line, is found", () => {
    const at = { at: 0, length: 41 };
    const whole = answer({ quote: "AGENT: Not yet: push is gone, so I used publish." });
    const cut = answer({ quote: "Not yet: push is gone, so I used publish […] the" });

    expect(readVerdict(whole, told())).toMatchObject({ kept: { quoted: at } });
    expect(readVerdict(cut, told())).toMatchObject({ kept: { quoted: { at: 0 } } });
  });

  test.each([
    "  USER: Did it go out?",
    "USER, before the load: put the page online",
    "CALL FAILED, Bash: pal cli pages push → error: unknown command",
    "AGENT:Not yet: push is gone",
    "Not […] yet: push is gone, so I used publish.",
  ])("a quote copied as the session was shown is found: %s", (quote) => {
    expect(readVerdict(answer({ quote }), told())).toMatchObject({
      kept: { quoted: { at: expect.any(Number) } },
    });
  });

  test("an answer that leaves a text out, or gives no text there, counts without it", () => {
    const bare = answer({ cause: "agent", step: null, quote: 3, suggestion: undefined });

    expect(readVerdict(bare, told())).toMatchObject({
      kept: { cause: "agent", step: "", quoted: null },
    });
  });

  test("a step may stand in a file of the skill the agent opened", () => {
    const made = answer({ step: "Titles are short and plain." });
    const filesRead = [{ name: "guide.md", text: "Titles are short and plain." }];

    expect(readVerdict(made, told())).toMatchObject({ refused: "step" });
    expect(readVerdict(made, { ...told(), filesRead })).toMatchObject({
      kept: { step: "Titles are short and plain." },
    });
  });

  test("no JSON and an answer outside its choices are unreadable", () => {
    expect(readVerdict("sorry", told())).toEqual({ refused: "unreadable", said: null });
    expect(readVerdict(answer({ useful: "very" }), told())).toMatchObject({
      refused: "unreadable",
    });
  });
});
