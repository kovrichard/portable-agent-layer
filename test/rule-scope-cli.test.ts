import { beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, eventsSince } from "../src/bronze/events";
import { runRule } from "../src/cli/rule";
import {
  antigravityFilename,
  copilotFilename,
  cursorFilename,
  getSemiStaticSources,
} from "../src/context/semi-static";
import {
  addDraft,
  projectOpinionsContext,
  readRules,
} from "../src/opinions/adaptation-rules";
import { renameProject } from "../src/progress/project-rename";
import { deleteProject, writeProject } from "../src/progress/projects";
import { decideFromPage } from "../src/tools/control-room/relationship";
import { captureConsole } from "./lib/console-capture";
import { sandboxContextRuleDirs } from "./lib/context-rule-dirs";
import { fakeProject, projectsHome } from "./lib/projects-lib-fixture";
import { removeOnceReleased } from "./lib/remove-once-released";
import { draftInput } from "./lib/rules";
import { outsideRepoHome } from "./lib/test-home";

const HOME = projectsHome(import.meta.file);

function checkout(): string {
  const dir = resolve(outsideRepoHome(import.meta.file), "checkout");
  mkdirSync(resolve(dir, ".git"), { recursive: true });

  return realpathSync(dir);
}

const HERE = checkout();

beforeEach(() => {
  removeOnceReleased(resolve(HOME, "records"));
  removeOnceReleased(resolve(HOME, "bindings.json"));
});

function register(name: string, path?: string): void {
  writeProject(fakeProject({ name, path, remote: `github.com/demo/${name}` }));
}

const registerHere = (name: string) => register(name, HERE);

async function rule(...args: string[]) {
  const started = process.cwd();
  const output = captureConsole();
  process.chdir(HERE);

  try {
    const code = await runRule(args);

    return { code, log: output.log.join("\n").split("\n"), error: output.error.join("") };
  } finally {
    process.chdir(started);
    output.restore();
  }
}

const add = (when: string, ...rest: string[]) =>
  rule("add-opinion", "--when", when, "--steering", "Do it so.", ...rest);

const scopes = () => readRules().map((r) => [r.when, r.project ?? "everywhere"]);

const decisions = () =>
  eventsSince("rule_decision", new Date(0)).map((e) => [e.rule, e.decision, e.scope]);

describe("pal cli rule add-opinion --project", () => {
  test("saves for the named project and says so", async () => {
    register("demo");
    const { code, log } = await add("Naming a file", "--project", "demo");
    const [{ id }] = readRules();

    expect(code).toBe(0);
    expect(log[0]).toBe(`Rule ${id} saved, applies in project demo only: Naming a file`);
    expect(scopes()).toEqual([["Naming a file", "demo"]]);
  });

  test("with no value it means the project of this folder, wherever the flag stands", async () => {
    registerHere("here");

    expect((await add("Last", "--project")).code).toBe(0);
    const between = ["--when", "Between", "--project", "--steering", "Do it so."];
    expect((await rule("add-opinion", ...between)).code).toBe(0);
    expect(scopes()).toEqual([
      ["Last", "here"],
      ["Between", "here"],
    ]);
  });

  test("an unknown slug, or a folder without a project, saves nothing and says why", async () => {
    const unknown = await add("Naming a file", "--project", "ghost");
    const nowhere = await add("Naming a file", "--project");

    expect([unknown.code, nowhere.code]).toEqual([1, 1]);
    expect(unknown.error).toStartWith("error: no project is named ghost");
    expect(nowhere.error).toStartWith("error: this folder belongs to no project");
    expect(readRules()).toEqual([]);
  });

  test("without the flag it is everywhere, even inside a project", async () => {
    registerHere("here");
    await add("Naming a file");

    expect(scopes()).toEqual([["Naming a file", "everywhere"]]);
  });

  test("a former name of a renamed project saves under its current one", async () => {
    register("old");
    await add("Before", "--project", "old");
    renameProject("old", "new");
    await add("After", "--project", "old");
    const repeated = await add("Before", "--project", "new");

    expect(scopes()).toEqual([
      ["Before", "old"],
      ["After", "new"],
    ]);
    expect(repeated.log[0]).toContain("was already saved, applies in project new only");
  });

  test("what already applies everywhere is not saved again for a project", async () => {
    register("demo");
    await add("Naming a file");
    const [{ id }] = readRules();
    const { code, log } = await add("Naming a file", "--project", "demo");

    expect(code).toBe(0);
    expect(log[0]).toBe(`Rule ${id} already applies everywhere: Naming a file`);
    expect(scopes()).toEqual([["Naming a file", "everywhere"]]);
  });

  test("an empty slug is an error, not this folder's project", async () => {
    registerHere("here");

    expect((await add("Naming a file", "--project", "")).error).toStartWith(
      "error: --project is empty"
    );
    expect(readRules()).toEqual([]);
  });

  test("an empty value of another option is not blamed on --project", async () => {
    registerHere("here");
    const { code, error } = await add("Naming a file", "--project", "--evidence", "");

    expect([code, error]).toEqual([0, ""]);
    expect(scopes()).toEqual([["Naming a file", "here"]]);
  });

  test("the same words with spaces around them are already saved", async () => {
    await add("Naming a file");
    const { log } = await add("  Naming a file\n");

    expect(log[0]).toContain("was already saved, ");
    expect(readRules()).toHaveLength(1);
  });

  test("a situation of spaces only is refused", async () => {
    expect((await add("   ")).error).toStartWith("error: --when is required");
    expect(readRules()).toEqual([]);
  });
});

describe("pal cli rule scope", () => {
  test("moves a rule to a project and back, each move an event in bronze", async () => {
    register("demo");
    await add("Naming a file");
    const [{ id }] = readRules();

    const moved = await rule("scope", id, "--project", "demo");
    expect(moved).toMatchObject({ code: 0 });
    expect(moved.log[0]).toBe(
      `Rule ${id} now applies in project demo only: Naming a file`
    );
    expect(scopes()).toEqual([["Naming a file", "demo"]]);
    const back = await rule("scope", id, "--everywhere");
    expect(back.log[0]).toBe(`Rule ${id} now applies everywhere: Naming a file`);
    expect(decisions()).toEqual([
      [id, "added", null],
      [id, "moved", "demo"],
      [id, "moved", null],
    ]);
  });

  test("a rule already there is left alone, with no event", async () => {
    await add("Naming a file");
    const [{ id }] = readRules();
    const { code, log } = await rule("scope", id, "--everywhere");

    expect(code).toBe(0);
    expect(log[0]).toBe(`Rule ${id} already applies everywhere: Naming a file`);
    expect(decisions()).toHaveLength(1);
  });

  test("needs exactly one of --project and --everywhere, and a known rule", async () => {
    register("demo");
    await add("Naming a file");
    const [{ id }] = readRules();

    expect((await rule("scope", id)).error).toStartWith(
      "error: give --project <slug> or --everywhere"
    );
    expect((await rule("scope", id, "--everywhere", "--project", "demo")).code).toBe(1);
    expect((await rule("scope", "nope", "--everywhere")).error).toBe(
      "No rule with id nope"
    );
    expect(scopes()).toEqual([["Naming a file", "everywhere"]]);
  });
});

describe("pal cli rule list", () => {
  test("shows each rule's scope, a renamed project under its current name", async () => {
    register("old");
    await add("Everywhere one");
    await add("Project one", "--project", "old");
    renameProject("old", "new");
    addDraft(draftInput());

    const { log } = await rule("list", "--all");

    expect(log.filter((line) => line.startsWith("  scope:"))).toEqual([
      "  scope: everywhere",
      "  scope: project new",
      "  scope: everywhere",
    ]);
  });

  test("--json names a renamed project as it is called now", async () => {
    register("old");
    await add("Everywhere one");
    await add("Project one", "--project", "old");
    renameProject("old", "new");

    const { log } = await rule("list", "--all", "--json");

    expect(
      JSON.parse(log.join("\n")).map((r: { project?: string }) => r.project)
    ).toEqual([undefined, "new"]);
  });

  test("says when a rule's project is gone, so that it steers nowhere", async () => {
    register("demo");
    await add("Naming a file", "--project", "demo");
    deleteProject("demo");

    expect((await rule("list", "--all")).log).toContain(
      "  scope: project demo, which no longer exists, so this steers nowhere"
    );
  });
});

describe("the files every project loads", () => {
  const AGENTS = resolve(HOME, "agents");
  const PLUGIN = resolve(AGENTS, "PAL_GEMINI_DIR", "config", "plugins", "pal");
  const filesWithTheRule = () => {
    const [opinions] = getSemiStaticSources().filter(({ slug }) => slug === "opinions");
    const files = {
      claude: opinions.path,
      cursor: resolve(AGENTS, "PAL_CURSOR_DIR", "rules", cursorFilename(opinions)),
      copilot: resolve(
        AGENTS,
        "PAL_COPILOT_DIR",
        "instructions",
        copilotFilename(opinions)
      ),
      antigravity: resolve(PLUGIN, "rules", antigravityFilename(opinions)),
    };

    return Object.entries(files)
      .filter(([, path]) => readFileSync(path, "utf-8").includes("- Naming a file: "))
      .map(([agent]) => agent);
  };
  const EVERY_AGENT = ["claude", "cursor", "copilot", "antigravity"];

  beforeEach(() => {
    removeOnceReleased(AGENTS);
    sandboxContextRuleDirs(AGENTS);

    for (const dir of ["PAL_CURSOR_DIR", "PAL_COPILOT_DIR"])
      mkdirSync(resolve(AGENTS, dir), { recursive: true });
    mkdirSync(PLUGIN, { recursive: true });
  });

  test("hold an everywhere rule as soon as it is saved, moved back or kept from a draft", async () => {
    register("demo");
    await add("Naming a file");
    expect(filesWithTheRule()).toEqual(EVERY_AGENT);
    const [{ id }] = readRules();
    await rule("scope", id, "--project", "demo");
    await rule("scope", id, "--everywhere");
    expect(filesWithTheRule()).toEqual(EVERY_AGENT);
    await rule("retire", id);
    const draft = addDraft(draftInput({ when: "Naming a file" }));
    await rule("approve", draft.id);

    expect(filesWithTheRule()).toEqual(EVERY_AGENT);
  });

  test("lose a rule as soon as it moves to one project or is retired", async () => {
    register("demo");
    await add("Naming a file");
    const [{ id }] = readRules();
    expect(filesWithTheRule()).toEqual(EVERY_AGENT);
    await rule("scope", id, "--project", "demo");
    expect(filesWithTheRule()).toEqual([]);
    await rule("scope", id, "--everywhere");
    expect(filesWithTheRule()).toEqual(EVERY_AGENT);
    await rule("retire", id);

    expect(filesWithTheRule()).toEqual([]);
  });

  test("are each written on their own, and one that cannot be is named", async () => {
    register("demo");
    await add("Naming a file");
    const [{ id }] = readRules();
    const cursorFile = resolve(AGENTS, "PAL_CURSOR_DIR", "rules", "pal-opinions.mdc");
    const warning = `Warning: PAL could not write ${cursorFile}, so new sessions that load it do not see this change yet.`;
    chmodSync(cursorFile, 0o444);

    const unrelated = await add("Only in demo", "--project", "demo");
    expect(unrelated.log.join("\n")).not.toContain("could not write");
    const moved = await rule("scope", id, "--project", "demo");
    expect(moved.code).toBe(0);
    expect(moved.log).toContain(warning);
    expect(readRules()[0].project).toBe("demo");
    expect(filesWithTheRule()).toEqual(["cursor"]);
    const retired = await rule("retire", id);
    expect(retired.code).toBe(0);
    expect(retired.log).toContain(warning);

    chmodSync(cursorFile, 0o644);
    const next = await add("Another");
    expect(next.log.join("\n")).not.toContain("could not write");
    expect(filesWithTheRule()).toEqual([]);
  });

  test("follow a decision made on the control room's page too", async () => {
    const draft = addDraft(draftInput({ when: "Naming a file" }));
    decideFromPage(draft.id, "approved");
    expect(filesWithTheRule()).toEqual(EVERY_AGENT);
    decideFromPage(draft.id, "retired");

    expect(filesWithTheRule()).toEqual([]);
  });
});

describe("the size of the rules", () => {
  const SIZE = (everywhere: string, project = "") =>
    `Standing rules per session: ${everywhere} everywhere${project}`;
  const injected = (chars: number) =>
    appendEvent(
      "context_injected",
      { instructionsChars: chars, semiStaticChars: 0, dynamicChars: 0 },
      { session: "s1" }
    );

  test("is shown for everywhere and this folder's project, in characters / 4", async () => {
    registerHere("here");
    register("other");
    await add("Everywhere one");
    await add("Elsewhere", "--project", "other");
    const { log } = await add("Project one", "--project");

    const everywhere = [
      "## Opinions",
      "The user approved these from past corrections. Follow them on every turn:",
      "- Everywhere one: Do it so.",
    ].join("\n").length;
    const here = [
      "## Opinions for here only",
      "The user wants these in this project. Follow them on every turn:",
      "- Project one: Do it so.",
    ].join("\n").length;
    const line = SIZE(
      `1 (about ${Math.round(everywhere / 4)} tokens)`,
      `, 1 (about ${Math.round(here / 4)} tokens) in project here`
    );
    expect(log[1]).toBe(line);
    expect((await rule("list")).log).toEqual(["No drafts waiting.", "", line]);
    expect((await rule("list", "--all")).log.at(-1)).toBe(line);
  });

  test("follows the project a rule was saved for, not the folder", async () => {
    registerHere("here");
    register("other");

    expect((await add("Elsewhere", "--project", "other")).log[1]).toContain(
      "tokens) in project other"
    );
  });

  test("shows everywhere alone in a folder without a project", async () => {
    expect((await rule("list")).log.at(-1)).toBe(SIZE("0 (about 0 tokens)"));
  });

  test("warns once the rules outweigh the rest of the session start, and still saves", async () => {
    injected(400);
    const small = await add("Small");
    const big = await rule(
      "add-opinion",
      "--when",
      "Big",
      "--steering",
      "x ".repeat(300)
    );

    expect(small.log).toHaveLength(2);
    expect(big.code).toBe(0);
    expect(big.log[2]).toMatch(
      /^Warning: that is more than everything else PAL loads at session start \(about 100 tokens\)/
    );
    expect((await rule("list")).log.at(-1)).toStartWith("Warning: ");
    expect(readRules()).toHaveLength(2);
  });

  test("says so when what the rules outweigh is another project's session start", async () => {
    registerHere("here");
    injected(10);

    expect((await add("Naming a file", "--project")).log[2]).toEndWith(
      "This is an estimate from another project's newest session start, as none is recorded here yet."
    );
  });

  test("never warns while PAL has recorded no session start", async () => {
    const { log } = await rule(
      "add-opinion",
      "--when",
      "Big",
      "--steering",
      "x ".repeat(3000)
    );

    expect(log).toHaveLength(2);
  });
});

describe("the reminder a project's rules travel in", () => {
  const LIMIT = 10_000;
  const started = (
    day: number,
    besidesRules: number,
    project = "here",
    runtime: "claude" | "codex" = "claude"
  ) =>
    appendEvent(
      "context_injected",
      {
        instructionsChars: 50_000,
        semiStaticChars: 0,
        dynamicChars: besidesRules + 700,
        rulesChars: 900,
        reminderRulesChars: 700,
      },
      { ts: `2026-10-0${day}T10:00:00.000Z`, session: `s${day}`, project, runtime }
    );
  const listed = async () => (await rule("list")).log.slice(3);

  test("never warns about Claude Code from the longer reminder Codex gets", async () => {
    registerHere("here");
    await add("Naming a file", "--project");
    started(2, LIMIT, "here", "codex");
    expect(await listed()).toEqual([]);
    started(1, 0);
    expect(await listed()).toEqual([]);
    started(3, LIMIT);
    started(4, 0, "here", "codex");

    expect(await listed()).toEqual([expect.stringMatching(/^Warning: with its rules, /)]);
  });

  test("warns once they push it over what Claude Code passes on, and by how much", async () => {
    registerHere("here");
    await add("Naming a file", "--project");
    const rules = projectOpinionsContext(["here"]).length;
    started(1, LIMIT - rules);
    expect(await listed()).toEqual([]);
    started(2, LIMIT - rules + 1);

    expect(await listed()).toEqual([
      "Warning: with its rules, a session-start reminder of project here is about 10,001 characters, 1 over the 10,000 Claude Code passes on. It then shows only the first 2,000, so rules and the progress tree go missing. Retire or shorten some: `pal cli rule list --all`, then `pal cli rule retire <id>`.",
    ]);
  });

  test("warns from the project's own newest start, whichever project was worked on last", async () => {
    registerHere("here");
    await add("Naming a file", "--project");
    started(1, LIMIT);
    started(2, 0, "other");

    expect(await listed()).toEqual([
      expect.stringMatching(/^Warning: with its rules, .*<id>`\.$/),
    ]);
  });

  test("says the warning is an estimate when it takes another project's start", async () => {
    registerHere("here");
    await add("Naming a file", "--project");
    started(1, LIMIT, "other");

    expect(await listed()).toEqual([
      expect.stringMatching(
        /<id>`\. This is an estimate from another project's newest session start, as none is recorded here yet\.$/
      ),
    ]);
  });

  test("approving a draft prints what add-opinion prints: the sizes and the warning", async () => {
    register("old");
    started(1, LIMIT, "new");
    await add("Naming a file", "--project", "old");
    renameProject("old", "new");
    const { id } = addDraft(
      draftInput({ when: "Naming a folder", steering: "Do it so.", project: "new" })
    );
    const approved = await rule("approve", id);

    expect(approved.log[0]).toBe(
      `Rule ${id} approved, applies in project new only: Naming a folder`
    );
    expect(approved.log[1]).toMatch(
      /^Standing rules per session: 0 .* everywhere, 2 \(about \d+ tokens\) in project new$/
    );
    expect(approved.log[2]).toStartWith("Warning: with its rules, ");
  });

  test("approving words the project's opinion has under its former name adds none", async () => {
    register("old");
    await add("Naming a file", "--project", "old");
    renameProject("old", "new");
    const { id } = addDraft(
      draftInput({ when: "Naming a file", steering: "Do it so.", project: "new" })
    );

    expect((await rule("approve", id)).log[1]).toContain(
      "was already saved, applies in project new only"
    );
    expect(readRules()).toHaveLength(1);
  });

  test("a rule that goes over it is saved all the same", async () => {
    register("demo");
    started(1, LIMIT);
    const { code, log } = await add("Naming a file", "--project", "demo");

    expect(code).toBe(0);
    expect(log[2]).toStartWith("Warning: with its rules, ");
    expect(readRules()).toHaveLength(1);
  });

  test("a project without rules of its own is not what makes it too long", async () => {
    registerHere("here");
    await add("Everywhere one");
    started(1, LIMIT * 2);

    expect(await listed()).toEqual([]);
  });
});
