import { describe, expect, test } from "bun:test";
import {
  evidenceIn,
  filesReadIn,
  isClear,
  lastSignOf,
  namedCommands,
} from "../src/context/skill-check-evidence";
import type { CallStep, Step } from "../src/context/skill-check-steps";

const SKILL = `# Deploy

Ask with AskUserQuestion first. Check \`git status\` and the \`name\` field.

\`\`\`bash
pal cli skill run deploy upload --env <env>
STAGE=1 bun scripts/smoke.ts "$URL" && git push origin main
\`\`\`

\`\`\`yaml
name: no command
\`\`\`
`;

const call = (input: string, failure: string | null = null, more = {}): CallStep => ({
  kind: "call",
  turn: 0,
  tool: "Bash",
  input,
  failure,
  ...more,
});
const user = (text: string, reaction: string | null = "follow-up", turn = 1): Step => ({
  kind: "user",
  turn,
  text,
  reaction,
});
const agent = (text: string): Step => ({ kind: "agent", turn: 0, text });

describe("the commands a skill names", () => {
  test("are its first plain words, from shell fences and inline spans of known programs", () => {
    expect(namedCommands(SKILL)).toEqual([
      "pal cli skill run deploy upload",
      "bun scripts/smoke.ts",
      "git push origin main",
      "git status",
    ]);
  });

  test("leave out a bare command group and a trailing ellipsis", () => {
    const text = "`pal cli ...` is the tool: `pal cli pages push <dir>`, `gh pr ...`";

    expect(namedCommands(text)).toEqual(["pal cli pages push", "gh pr"]);
  });

  test("are any line of a shell fence, and elsewhere only one that starts a known program", () => {
    const fence = (language: string) => `\`\`\`${language}\n./deploy.sh now\n\`\`\``;

    expect(namedCommands(fence("bash "))).toEqual(["./deploy.sh now"]);

    for (const language of ["yaml", "fish", "shtml"])
      expect(namedCommands(fence(language))).toEqual([]);

    expect(namedCommands("Call `./deploy.sh now`.")).toEqual([]);
  });

  test("end before a flag or a value the reader fills in, and start after the variables", () => {
    expect(namedCommands("`git push --force origin`")).toEqual(["git push"]);
    expect(namedCommands("`bun run build:{env} now`")).toEqual(["bun run"]);
    expect(namedCommands("`STAGE=prod  DRY= bun run ship`")).toEqual(["bun run ship"]);
  });

  test("leave out the prompt sign and extra spaces", () => {
    const shown = "```console\n$  git   push origin\n```\nThen `$ gh pr  view`.";

    expect(namedCommands(shown)).toEqual(["git push origin", "gh pr view"]);
  });
});

describe("what code counts in a use", () => {
  test("a named command that failed, and one that is not there", () => {
    const smoke = call("cd app && bun scripts/smoke.ts x", "Exit code 1\n2 failed");
    const upload = call("pal cli skill run deploy upload", "No tool 'upload.ts' in x");
    const found = evidenceIn(SKILL, [smoke, upload, call("grep -r x .", "Exit code 1")]);

    expect(found.failed).toEqual([smoke, upload]);
    expect(found.missing).toEqual([upload]);
  });

  test("the user's corrections and repeats, not every message", () => {
    const corrected = user("no, that is staging", "corrected");
    const repeated = user("deploy it to production", "repeated");
    const found = evidenceIn(SKILL, [corrected, repeated, user("and now the docs")]);

    expect(found.corrected as Step[]).toEqual([corrected, repeated]);
  });

  test("a named command that failed more than once, not the failures of the work", () => {
    const found = evidenceIn(SKILL, [
      call("bun scripts/smoke.ts a", "Exit code 1"),
      call("bun scripts/smoke.ts b", "Exit code 1"),
      call("cd app && bun test", "Exit code 1"),
      call("cd app && bun run build", "Exit code 1"),
    ]);

    expect(found.retried).toEqual(["bun scripts/smoke.ts"]);
  });

  test("named commands and tools that never ran", () => {
    const found = evidenceIn(SKILL, [
      call("git status"),
      call("pal cli skill run deploy upload --env x"),
      call("{}", null, { tool: "AskUserQuestion" }),
    ]);

    expect(found.unused).toEqual(["bun scripts/smoke.ts", "git push origin main"]);
  });

  test("a tool the skill asks for that was never called", () => {
    expect(evidenceIn("Ask with AskUserQuestion.", [call("ls")]).unused).toEqual([
      "AskUserQuestion",
    ]);
    expect(evidenceIn("Look it up with mcp__docs__search.", []).unused).toEqual([
      "mcp__docs__search",
    ]);
    expect(evidenceIn("Ask the user.", []).unused).toEqual([]);
  });

  test.each([
    "The skill doesn't say where the key is.",
    "The skill does not mention staging.",
    "SKILL.md is outdated here.",
    "I used scp instead of the upload from the skill.",
    "I am deviating from the skill here.",
  ])("the agent departs from it with: %s", (said) => {
    expect(evidenceIn(SKILL, [agent(said)]).deviated).toHaveLength(1);
  });

  test("the agent does not depart from it by using it", () => {
    const fine = ["The skill works. That page is wrong.", "I follow the skill's steps."];

    expect(evidenceIn(SKILL, fine.map(agent)).deviated).toEqual([]);
  });

  test("the agent saying that it departs from the skill", () => {
    const found = evidenceIn(SKILL, [
      agent("The skill's upload step no longer works, so I used scp."),
      agent("I skipped the smoke test."),
    ]);

    expect(found.deviated).toHaveLength(1);
  });

  test("only evidence that points at trouble is clear", () => {
    expect(isClear(evidenceIn(SKILL, [call("git status", "Exit code 128")]))).toBe(false);
    expect(isClear(evidenceIn(SKILL, [user("wrong", "corrected")]))).toBe(true);
  });

  test("each kind of trouble is clear on its own", () => {
    const again = call("bun scripts/smoke.ts a", "Exit code 1");
    const isClearWith = (...steps: Step[]) => isClear(evidenceIn(SKILL, steps));

    expect(isClearWith(again, again)).toBe(true);
    expect(isClearWith(agent("The skill is outdated here."))).toBe(true);
    expect(isClearWith(call("git status", "command not found"))).toBe(true);
    expect(isClearWith()).toBe(false);
  });
});

describe("the files of a skill the agent opened", () => {
  const FILES = ["guide.md", "tools/push.ts"];
  const opened = (...steps: Step[]) => filesReadIn("team:deploy", FILES, steps);

  test("a document it named, by its path or from inside the folder", () => {
    expect(opened(call("cat ~/.pal/skills/deploy/guide.md"))).toEqual(["guide.md"]);
    expect(opened(call("cd ~/skills/deploy/ && head guide.md"))).toEqual(["guide.md"]);
  });

  test("a script only when it was read, not when it ran", () => {
    const path = "C:\\pal\\skills\\deploy\\tools\\push.ts";

    expect(opened(call(`bun ${path}`))).toEqual([]);
    expect(opened(call(path, null, { tool: "Read" }))).toEqual(["tools/push.ts"]);
  });

  test("not another skill's file of that name, and not one that could not be opened", () => {
    expect(opened(call("cat ~/.pal/skills/other/guide.md"))).toEqual([]);
    expect(opened(call("cat ~/.pal/skills/deploy/my-guide.md"))).toEqual([]);
    expect(opened(call("cat ~/.pal/skills/deploy/guide.md", "denied"))).toEqual([]);
  });
});

describe("the last trace of a skill", () => {
  test("is a command it names or a file of its folder, by the message it followed", () => {
    const steps = [
      call("git status", null, { turn: 1 }),
      call("C:\\pal\\skills\\deploy\\notes.md", null, { turn: 3, tool: "Read" }),
      call("ls", null, { turn: 5 }),
    ];

    expect(lastSignOf("deploy", SKILL, steps)).toBe(3);
    expect(lastSignOf("deploy", SKILL, steps.slice(2))).toBe(0);
  });
});
