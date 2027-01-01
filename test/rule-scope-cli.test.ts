import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { appendEvent, eventsSince } from "../src/bronze/events";
import { runRule } from "../src/cli/rule";
import { addDraft, readRules } from "../src/opinions/adaptation-rules";
import { mainCheckoutOf } from "../src/progress/main-checkout";
import { renameProject } from "../src/progress/project-rename";
import { writeProject } from "../src/progress/projects";
import { captureConsole } from "./lib/console-capture";
import { fakeProject, projectsHome } from "./lib/projects-lib-fixture";
import { removeOnceReleased } from "./lib/remove-once-released";

const HOME = projectsHome(import.meta.file);

beforeEach(() => {
  removeOnceReleased(resolve(HOME, "records"));
  removeOnceReleased(resolve(HOME, "bindings.json"));
});

function register(name: string, path?: string): void {
  writeProject(fakeProject({ name, path, remote: `github.com/demo/${name}` }));
}

const registerHere = (name: string) => register(name, mainCheckoutOf(process.cwd()));

async function rule(...args: string[]) {
  const output = captureConsole();

  try {
    const code = await runRule(args);

    return { code, log: output.log.join("\n").split("\n"), error: output.error.join("") };
  } finally {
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
    addDraft({ when: "Draft", steering: "s", evidence: [] });

    const { log } = await rule("list", "--all");

    expect(log.filter((line) => line.startsWith("  scope:"))).toEqual([
      "  scope: everywhere",
      "  scope: project new",
      "  scope: everywhere",
    ]);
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
