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
