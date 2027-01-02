import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { linkFile } from "./lib/links";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const TEST_HOME = testHome(import.meta.file);

beforeAll(async () => {
  removeOnceReleased(TEST_HOME);

  mkdirSync(resolve(TEST_HOME, "memory", "state"), { recursive: true });

  writeFileSync(
    resolve(TEST_HOME, "memory", "pal-settings.json"),
    JSON.stringify({
      identity: {
        ai: {
          name: "TestBot",
          fullName: "Test Bot System",
          displayName: "TESTBOT",
          catchphrase: "{name} here, ready to test.",
        },
        principal: {
          name: "TestUser",
          timezone: "UTC",
        },
      },
    })
  );

  // Mark setup as complete so buildSetupPrompt returns null
  writeFileSync(
    resolve(TEST_HOME, "memory", "state", "setup.json"),
    JSON.stringify({
      version: 1,
      completed: true,
      steps: {},
    })
  );

  process.env.PAL_HOME = TEST_HOME;
  const { reload } = await import("../src/core/settings");
  reload();
});

describe("buildClaudeMd", () => {
  test("resolves identity variables from pal-settings.json", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");
    const result = buildClaudeMd();

    expect(result).toContain("You are TestBot");
    expect(result).toContain("TESTBOT");
    expect(result).toContain("TestBot here, ready to test.");
  });

  test("asks for a closing line in the assistant's name, also before a question", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");
    const result = buildClaudeMd();

    expect(result).toContain("\n🗣️ TestBot: ");
    expect(result).toMatch(/closing line included.*AskUserQuestion/);
  });

  test("lets the closing line stand alone only when the user needs nothing else", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");

    expect(buildClaudeMd()).toMatch(
      /whole reply when there is nothing else the user needs\. A warning, an open point or the next step is never left out/
    );
  });

  test.each([
    "══",
    "MINIMAL",
    "NATIVE",
    "ALGORITHM",
    "ITERATION",
    "output format",
    "ANY mode",
    "Classify the request",
  ])("no longer sorts replies or asks for a header: %s", async (gone) => {
    const { buildClaudeMd } = await import("../src/context/claude-md");

    expect(buildClaudeMd()).not.toContain(gone);
  });

  test("includes context routing", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");
    const result = buildClaudeMd();

    // Context routing is now inlined in AGENTS.md.template (no separate file).
    expect(result).toContain("Context Routing");
    expect(result).toContain("~/.pal/telos/GOALS.md");
  });

  test("every PAL doc it names ships with PAL", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");
    const { assets } = await import("../src/core/paths");
    const named = [...buildClaudeMd().matchAll(/~\/\.pal\/docs\/([A-Z_]+\.md)/g)].map(
      (match) => match[1]
    );

    expect(named).toContain("README.md");
    expect(named.filter((doc) => !existsSync(resolve(assets.palDocs(), doc)))).toEqual(
      []
    );
  });

  test("states the five conditions of finished work, and no steps to follow", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");
    const conditions = buildClaudeMd().split("## Finished Work\n")[1].split("\n---\n")[0];

    expect(conditions.match(/^- \*\*/gm)).toHaveLength(5);
    expect(conditions).not.toContain("MANDATORY FIRST ACTION");
  });

  test("always carries the progress-tree rule", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");
    expect(buildClaudeMd()).toContain("\n- **Keep the progress tree true** —");
  });

  test("omits setup prompt when setup is complete", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");
    const result = buildClaudeMd();

    expect(result).not.toContain("SETUP_PROMPT");
  });

  test("carries the environment detected at install, right after the identity", async () => {
    mkdirSync(resolve(TEST_HOME, "cache"), { recursive: true });
    const envFile = resolve(TEST_HOME, "cache", "environment.json");
    writeFileSync(
      envFile,
      JSON.stringify({
        os: "Windows 11 (build 22631)",
        arch: "x64",
        found: [{ name: "python", version: "3.12.1" }],
        missing: ["perl"],
        detectedAt: "2026-11-05",
      })
    );

    try {
      const { buildClaudeMd } = await import("../src/context/claude-md");
      const result = buildClaudeMd();
      expect(result).toContain("ready to test.\n\n## Environment\n");
      expect(result).toContain("- OS: Windows 11 (build 22631), x64\n");
      expect(result).toContain("- Not found: perl\n\n## Closing Line");
    } finally {
      removeOnceReleased(envFile);
    }
  });

  test("leaves no placeholder when nothing was detected yet", async () => {
    const { buildClaudeMd } = await import("../src/context/claude-md");
    const result = buildClaudeMd();
    expect(result).not.toContain("{{ENVIRONMENT}}");
    expect(result).toContain("ready to test.\n\n## Closing Line");
  });
});

describe("buildClaudeCodeMd", () => {
  test("includes template content", async () => {
    const { buildClaudeCodeMd } = await import("../src/context/claude-md");
    const result = buildClaudeCodeMd();
    expect(result).toContain("You are TestBot");
    expect(result).toContain("## Closing Line");
  });

  test("prepends @import for the opinions digest when file exists", async () => {
    const relationshipDir = resolve(TEST_HOME, "memory", "relationship");
    mkdirSync(relationshipDir, { recursive: true });
    writeFileSync(resolve(relationshipDir, "opinions-context.md"), "## Opinions\n- a");

    const { buildClaudeCodeMd } = await import("../src/context/claude-md");
    const result = buildClaudeCodeMd();
    expect(result).toMatch(/^@.*relationship.*opinions-context\.md/);

    removeOnceReleased(relationshipDir);
  });

  test("omits @import when the opinions digest does not exist", async () => {
    const { buildClaudeCodeMd } = await import("../src/context/claude-md");
    const result = buildClaudeCodeMd();
    expect(result).not.toContain("@");
  });
});

describe("needsRebuild", () => {
  test("returns true when no AGENTS.md exists", async () => {
    // Dirs of its own: the sibling symlink-repair test calls regenerateIfNeeded(),
    // which writes an AGENTS.md into the shared .claude/.opencode pair.
    process.env.PAL_CLAUDE_DIR = resolve(TEST_HOME, ".claude-empty");
    process.env.PAL_OPENCODE_DIR = resolve(TEST_HOME, ".opencode-empty");
    mkdirSync(resolve(TEST_HOME, ".claude-empty"), { recursive: true });
    mkdirSync(resolve(TEST_HOME, ".opencode-empty"), { recursive: true });

    const { needsRebuild } = await import("../src/context/claude-md");
    expect(needsRebuild()).toBe(true);

    delete process.env.PAL_CLAUDE_DIR;
    delete process.env.PAL_OPENCODE_DIR;
  });

  test("repairs stale Codex AGENTS.md symlink target", async () => {
    if (process.platform === "win32") return;

    process.env.PAL_CLAUDE_DIR = resolve(TEST_HOME, ".claude");
    process.env.PAL_OPENCODE_DIR = resolve(TEST_HOME, ".opencode");
    process.env.PAL_CODEX_DIR = resolve(TEST_HOME, ".codex");
    process.env.PAL_GEMINI_DIR = resolve(TEST_HOME, ".gemini");

    const staleDir = resolve(TEST_HOME, ".stale-opencode");
    const codexDir = resolve(TEST_HOME, ".codex");
    const expectedTarget = resolve(TEST_HOME, ".opencode", "AGENTS.md");
    const staleTarget = resolve(staleDir, "AGENTS.md");
    const codexAgents = resolve(codexDir, "AGENTS.md");

    mkdirSync(staleDir, { recursive: true });
    mkdirSync(codexDir, { recursive: true });
    writeFileSync(staleTarget, "# stale\n", "utf-8");
    linkFile(staleTarget, codexAgents);

    const { regenerateIfNeeded } = await import("../src/context/claude-md");
    regenerateIfNeeded();

    expect(resolve(codexDir, readlinkSync(codexAgents))).toBe(expectedTarget);

    delete process.env.PAL_CLAUDE_DIR;
    delete process.env.PAL_OPENCODE_DIR;
    delete process.env.PAL_CODEX_DIR;
    delete process.env.PAL_GEMINI_DIR;
  });
});

describe("ensureAntigravityRule", () => {
  const geminiDir = resolve(TEST_HOME, ".gemini-rule");
  const pluginDir = resolve(geminiDir, "config", "plugins", "pal");
  const rulePath = resolve(pluginDir, "rules", "pal.md");

  beforeEach(() => {
    removeOnceReleased(geminiDir);
    process.env.PAL_GEMINI_DIR = geminiDir;
  });

  test("writes AGENTS.md as an always-on plugin rule", async () => {
    mkdirSync(pluginDir, { recursive: true });

    const { ensureAntigravityRule } = await import("../src/context/claude-md");
    ensureAntigravityRule();

    const rule = readFileSync(rulePath, "utf-8");
    expect(rule).toStartWith("---\ntrigger: always_on\ndescription: ");
    expect(rule).toContain("TestBot");
  });

  test("leaves agy alone when the PAL plugin is not installed", async () => {
    const { ensureAntigravityRule } = await import("../src/context/claude-md");
    ensureAntigravityRule();

    expect(existsSync(geminiDir)).toBe(false);
  });
});
