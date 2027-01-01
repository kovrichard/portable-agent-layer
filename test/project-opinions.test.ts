import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSystemReminder } from "../src/context/context";
import { scopeRules } from "../src/context/mode";
import { getSemiStaticSources } from "../src/context/semi-static";
import { reload } from "../src/core/settings";
import { writeContextDigests } from "../src/hooks/handlers/context-digests";
import { addOpinion, moveOpinion } from "../src/opinions/adaptation-rules";
import { renameProject } from "../src/progress/project-rename";
import { writeProject } from "../src/progress/projects";
import { fakeProject, projectsHome } from "./lib/projects-lib-fixture";
import { removeOnceReleased } from "./lib/remove-once-released";
import { outsideRepoHome } from "./lib/test-home";

const HOME = projectsHome(import.meta.file);
const FIXTURES = outsideRepoHome(import.meta.file);
const AGENTS = ["claude", "opencode", "cursor", "copilot", "codex"] as const;
const settingsFile = resolve(HOME, "settings.json");

beforeEach(() => {
  delete process.env.CLAUDE_PROJECT_DIR;
  removeOnceReleased(settingsFile);
  removeOnceReleased(resolve(HOME, "records"));
  removeOnceReleased(resolve(HOME, "memory"));
  reload();
});

function checkout(name: string): string {
  const dir = resolve(FIXTURES, name);
  mkdirSync(resolve(dir, ".git", "worktrees", "task"), { recursive: true });

  return dir;
}

function project(name: string): string {
  const path = checkout(name);
  writeProject(fakeProject({ name, path, remote: `github.com/demo/${name}` }));

  return path;
}

/** A worktree of the checkout that lives outside it, as git links one. */
function linkedWorktree(main: string, name: string): string {
  const dir = resolve(FIXTURES, "worktrees", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    resolve(dir, ".git"),
    `gitdir: ${resolve(main, ".git", "worktrees", "task")}\n`
  );

  return dir;
}

function startsWith(dir: string, options: Parameters<typeof buildSystemReminder>[0]) {
  process.env.CLAUDE_PROJECT_DIR = dir;

  return buildSystemReminder(options);
}

const saveFor = (slug: string, when = "Naming a file") =>
  addOpinion({ when, steering: "Use snake case.", evidence: [] }, [slug]);

const RULE = "- Naming a file: Use snake case.";

describe("the opinions of one project at session start", () => {
  test.each(AGENTS)("%s gets them in that project and in no other", (agent) => {
    const shop = project("shop");
    const blog = project("blog");
    saveFor("shop");

    expect(startsWith(shop, { agent })).toContain(
      `${scopeRules()}\n## Opinions for shop only\n`
    );
    expect(startsWith(shop, { agent })).toContain(RULE);
    expect(startsWith(blog, { agent })).not.toContain(RULE);
    expect(startsWith(checkout("loose"), { agent })).not.toContain(RULE);
  });

  test.each(AGENTS)("%s gets them again after a compaction", (agent) => {
    const shop = project("shop");
    const blog = project("blog");
    saveFor("shop");

    expect(startsWith(shop, { agent, lean: true })).toContain(RULE);
    expect(startsWith(blog, { agent, lean: true })).not.toContain(RULE);
  });

  test("a session in a linked worktree gets its project's", () => {
    const worktree = linkedWorktree(project("shop"), "shop-task");
    saveFor("shop");

    expect(startsWith(worktree, { agent: "claude" })).toContain(RULE);
    expect(startsWith(worktree, { agent: "claude", lean: true })).toContain(RULE);
  });

  test("a renamed project keeps the ones saved under its old name", () => {
    const shop = project("shop");
    saveFor("shop");
    renameProject("shop", "store");

    expect(startsWith(shop, { agent: "claude" })).toContain(
      `## Opinions for store only\nThe user wants these in this project. Follow them on every turn:\n${RULE}`
    );
  });

  test("the switch that turns opinions off in the reminder turns these off too", () => {
    const shop = project("shop");
    saveFor("shop");
    writeFileSync(settingsFile, JSON.stringify({ dynamicContext: { opinions: false } }));
    reload();

    expect(startsWith(shop, { agent: "claude" })).not.toContain(RULE);
  });
});

describe("the digest every project loads", () => {
  const digest = () => {
    writeContextDigests();
    const [opinions] = getSemiStaticSources().filter(({ slug }) => slug === "opinions");

    return readFileSync(opinions.path, "utf-8");
  };

  test("never holds a project's opinion", () => {
    addOpinion({ when: "Anywhere", steering: "Do it so.", evidence: [] });
    saveFor("shop");

    expect(digest()).toContain("- Anywhere: Do it so.");
    expect(digest()).not.toContain(RULE);
  });

  test("drops the last everywhere opinion once it moves to a project", () => {
    const added = addOpinion({ when: "Naming a file", steering: "x", evidence: [] });
    expect(digest()).toContain("Naming a file");
    moveOpinion(added.rule.id, ["shop"]);

    expect(digest()).not.toContain("Naming a file");
  });
});
