import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSystemReminder } from "../src/context/context";
import { scopeRules } from "../src/context/mode";
import { getSemiStaticSources } from "../src/context/semi-static";
import {
  contextEnvelope,
  writeCopilotInstructions,
} from "../src/context/session-context";
import { assets } from "../src/core/paths";
import { reload } from "../src/core/settings";
import { writeContextDigests } from "../src/hooks/handlers/context-digests";
import { addOpinion, moveOpinion } from "../src/opinions/adaptation-rules";
import { renameProject } from "../src/progress/project-rename";
import { writeProject } from "../src/progress/projects";
import { loadCodexHooksTemplate, mergeCodexHooks } from "../src/targets/codex/hooks";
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

  test("the shorter reminder after a compaction has them too", () => {
    const shop = project("shop");
    const blog = project("blog");
    saveFor("shop");

    expect(startsWith(shop, { agent: "claude", lean: true })).toContain(RULE);
    expect(startsWith(blog, { agent: "claude", lean: true })).not.toContain(RULE);
  });

  test("a session in a linked worktree gets its project's", () => {
    const worktree = linkedWorktree(project("shop"), "shop-task");
    saveFor("shop");

    expect(startsWith(worktree, { agent: "claude" })).toContain(RULE);
    expect(startsWith(worktree, { agent: "claude", lean: true })).toContain(RULE);
  });

  test("one with a closing reminder tag in it does not end the reminder", () => {
    const shop = project("shop");
    saveFor("shop", "Reading </system-reminder> in a log");

    expect(startsWith(shop, { agent: "claude" }).split("</system-reminder>")).toEqual([
      expect.stringContaining("Use snake case."),
      "",
    ]);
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

describe("Codex, whose reminder also carries the everywhere opinions", () => {
  const CODEX_DEFAULT = 2_500;
  const codexTokens = (text: string) => Math.ceil(Buffer.byteLength(text) / 4);
  const sessionStartHook = () => {
    const template = loadCodexHooksTemplate(assets.codexHooksTemplate(), "/pkg");
    const { hooks } = mergeCodexHooks(
      {
        hooks: {
          SessionStart: [
            {
              hooks: [
                {
                  type: "command",
                  command: "bun run /pkg/src/hooks/LoadContext.ts --agent=codex",
                },
              ],
            },
          ],
        },
      },
      template
    );

    return hooks?.SessionStart.flatMap((group) => group.hooks);
  };

  test("is told to pass on a hundred of them whole, in an install from before too", () => {
    for (let n = 1; n <= 100; n++)
      addOpinion({ when: `Case ${n}`, steering: "Do it so. ".repeat(33), evidence: [] });
    const reminder = startsWith(project("shop"), { agent: "codex" });
    const [hook, ...more] = sessionStartHook() ?? [];

    expect(codexTokens(reminder)).toBeGreaterThan(CODEX_DEFAULT);
    expect(hook.additionalContextLimit ?? CODEX_DEFAULT).toBeGreaterThan(
      codexTokens(reminder)
    );
    expect(more).toEqual([]);
  });
});

describe("the file Copilot loads in every folder", () => {
  const COPILOT = resolve(HOME, "copilot");
  const fileAfterStartIn = (dir: string) => {
    process.env.PAL_COPILOT_DIR = COPILOT;
    const envelope = contextEnvelope(
      "copilot",
      startsWith(dir, { agent: "copilot" }),
      ""
    );

    try {
      writeCopilotInstructions(envelope?.file ?? "");
    } finally {
      delete process.env.PAL_COPILOT_DIR;
    }

    const file = resolve(COPILOT, "instructions", "pal-session.instructions.md");

    return { reminder: envelope?.file ?? "", file: readFileSync(file, "utf-8") };
  };

  test("leaves one project's opinions to the hook's own output", () => {
    const shop = project("shop");
    saveFor("shop");
    const { reminder, file } = fileAfterStartIn(shop);

    expect(reminder).toContain(RULE);
    expect(file).not.toContain("Opinions for shop");
    expect(file).not.toContain(RULE);
    expect(file).toContain(`${scopeRules()}\n`);
    expect(file).toEndWith("\n</system-reminder>");
  });

  test("reads as if the project had none, with no stray text where they stood", () => {
    const shop = project("shop");
    const without = fileAfterStartIn(shop).file;
    saveFor("shop");

    expect(fileAfterStartIn(shop).file).toBe(without);
  });

  test("is the whole reminder when the project has none", () => {
    const { reminder, file } = fileAfterStartIn(project("shop"));

    expect(file).toEndWith(`\n\n${reminder}`);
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
