import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { LEFTOVERS } from "../src/cli/leftovers";
import { linkFile } from "./lib/links";
import { freshTestDir } from "./lib/test-home";

let DIR: string;
const at = (...parts: string[]) => resolve(DIR, ...parts);

beforeEach(() => {
  DIR = freshTestDir(import.meta.file);
  process.env.PAL_HOME = at("home");
  process.env.PAL_CLAUDE_DIR = at(".claude");
  process.env.PAL_OPENCODE_DIR = at(".opencode");
  process.env.PAL_COPILOT_DIR = at(".copilot");
  process.env.PAL_CURSOR_DIR = at(".cursor");
  process.env.PAL_GEMINI_DIR = at(".gemini");
});

function write(path: string, content: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
}

const json = (path: string) => JSON.parse(readFileSync(path, "utf-8"));

function leftover(id: string) {
  const found = LEFTOVERS.find((l) => l.id === id);
  if (!found) throw new Error(`no leftover ${id}`);

  return found;
}

function cleanUp(id: string): string[] {
  const l = leftover(id);
  const found = l.find();
  if (found.length > 0) l.remove();
  expect(l.find()).toEqual([]);

  return found;
}

describe("Claude Code Grep()/Glob() rules", () => {
  test("removes path-scoped rules and keeps bare tool rules and the rest", () => {
    write(at(".claude", "settings.json"), {
      permissions: {
        allow: ["Read(//*)", "Grep(//*)", "Glob(//*)", "Grep", "Glob", "WebFetch"],
      },
      model: "keep",
    });

    expect(cleanUp("claude-file-tool-rules")).toEqual(["Grep(//*)", "Glob(//*)"]);
    expect(json(at(".claude", "settings.json"))).toEqual({
      permissions: { allow: ["Read(//*)", "Grep", "Glob", "WebFetch"] },
      model: "keep",
    });
  });

  test("nothing to do without Claude Code settings", () => {
    expect(leftover("claude-file-tool-rules").find()).toEqual([]);
  });
});

describe("the retired dark-factory plugin in Claude Code's settings", () => {
  const ID = "claude-dark-factory-plugin";
  const settingsFile = () => at(".claude", "settings.json");

  test.each([true, false])(
    "set to %p, goes alone: PAL's other plugin and the user's own stay",
    (enabled) => {
      const kept = {
        "pal-status@pal": true,
        "formatter@mine": true,
        "dark-factory@mine": false,
      };
      write(settingsFile(), {
        enabledPlugins: { "dark-factory@pal": enabled, ...kept },
        model: "keep",
      });

      expect(cleanUp(ID)).toEqual(["enabledPlugins.dark-factory@pal"]);
      expect(json(settingsFile())).toEqual({ enabledPlugins: kept, model: "keep" });
    }
  );

  test("takes the empty list with it", () => {
    write(settingsFile(), {
      enabledPlugins: { "dark-factory@pal": true },
      model: "keep",
    });

    cleanUp(ID);

    expect(json(settingsFile())).toEqual({ model: "keep" });
  });

  test.each([
    ["no settings", null],
    ["no plugins", { model: "keep" }],
    ["only other plugins", { enabledPlugins: { "formatter@mine": true } }],
  ])("with %s there is nothing to do", (_name, settings) => {
    if (settings) write(settingsFile(), settings);

    expect(leftover(ID).find()).toEqual([]);
  });
});

describe("PROJECTS.md loaded at startup", () => {
  test("removes it and keeps the other startup files", () => {
    write(at("home", "memory", "pal-settings.json"), {
      loadAtStartup: { files: ["telos/GOALS.md", "memory/PROJECTS.md"] },
    });

    cleanUp("startup-projects-md");

    expect(json(at("home", "memory", "pal-settings.json")).loadAtStartup.files).toEqual([
      "telos/GOALS.md",
    ]);
  });

  test("a malformed settings file is left alone", () => {
    write(at("home", "memory", "pal-settings.json"), "{ not json");

    expect(leftover("startup-projects-md").find()).toEqual([]);
  });
});

describe("opencode plugin under its old name", () => {
  test("removes pai-plugin.ts and keeps pal-plugin.ts", () => {
    write(at(".opencode", "plugins", "pai-plugin.ts"), "old");
    write(at(".opencode", "plugins", "pal-plugin.ts"), "current");

    cleanUp("opencode-pai-plugin");

    expect(existsSync(at(".opencode", "plugins", "pal-plugin.ts"))).toBe(true);
  });
});

describe.skipIf(process.platform === "win32")("Copilot instructions link", () => {
  test("removes a link to AGENTS.md", () => {
    write(at("home", "AGENTS.md"), "# agents");
    mkdirSync(at(".copilot"), { recursive: true });
    linkFile(at("home", "AGENTS.md"), at(".copilot", "copilot-instructions.md"));

    cleanUp("copilot-instructions-link");
  });

  test("leaves a copilot-instructions.md the user wrote", () => {
    write(at(".copilot", "copilot-instructions.md"), "my own instructions");

    expect(leftover("copilot-instructions-link").find()).toEqual([]);
  });
});

const RETIRED_CONTEXT_SOURCES: [string, string, string[]][] = [
  ["failures-digest-context", "failures", ["learning", "failures-digest.md"]],
  ["self-model-context", "self-model", ["self-model", "current.md"]],
  ["wisdom-context", "wisdom", ["wisdom", "context.md"]],
];

describe.each(RETIRED_CONTEXT_SOURCES)(
  "%s wired into the agents",
  (id, slug, digestPath) => {
    const digest = () => at("home", "memory", ...digestPath);

    test("removes each agent's copy and opencode's entry, keeps the digest itself", () => {
      write(digest(), "lessons");
      write(at(".cursor", "rules", `pal-${slug}.mdc`), "lessons");
      write(at(".cursor", "rules", "pal-opinions.mdc"), "opinions");
      write(at(".copilot", "instructions", `pal-${slug}.instructions.md`), "lessons");
      write(
        at(".gemini", "config", "plugins", "pal", "rules", `pal-${slug}.md`),
        "lessons"
      );
      write(at(".opencode", "config.json"), {
        instructions: [digest(), "/keep/me.md"],
        model: "keep",
      });

      expect(cleanUp(id)).toHaveLength(4);

      expect(existsSync(digest())).toBe(true);
      expect(existsSync(at(".cursor", "rules", "pal-opinions.mdc"))).toBe(true);
      expect(json(at(".opencode", "config.json"))).toEqual({
        instructions: ["/keep/me.md"],
        model: "keep",
      });
    });

    test("nothing to do on a fresh install", () => {
      expect(leftover(id).find()).toEqual([]);
    });
  }
);

describe("allow rules for retired pal cli verbs", () => {
  test("removes them from Claude Code and Antigravity and keeps every other rule", () => {
    write(at(".claude", "settings.json"), {
      permissions: {
        allow: [
          "Bash(pal cli project *)",
          "Bash(pal cli thread *)",
          "Bash(pal cli relationship-note *)",
          "Bash(pal cli wisdom-frame *)",
          "Bash(pal cli algorithm-reflect *)",
          "Bash(pal cli analyze *)",
          "Bash(pal cli synthesize *)",
        ],
      },
      model: "keep",
    });
    write(at(".gemini", "antigravity-cli", "settings.json"), {
      permissions: {
        allow: [
          "command(pal cli project)",
          "command(pal cli thread)",
          "command(pal cli algorithm-synthesize)",
        ],
      },
    });

    expect(leftover("retired-verb-rules").description).toContain(
      "algorithm-synthesize, analyze, synthesize — those commands are gone"
    );
    expect(cleanUp("retired-verb-rules")).toEqual([
      "Bash(pal cli thread *)",
      "Bash(pal cli relationship-note *)",
      "Bash(pal cli wisdom-frame *)",
      "Bash(pal cli algorithm-reflect *)",
      "Bash(pal cli analyze *)",
      "Bash(pal cli synthesize *)",
      "command(pal cli thread)",
      "command(pal cli algorithm-synthesize)",
    ]);
    expect(json(at(".claude", "settings.json"))).toEqual({
      permissions: { allow: ["Bash(pal cli project *)"] },
      model: "keep",
    });
    expect(json(at(".gemini", "antigravity-cli", "settings.json"))).toEqual({
      permissions: { allow: ["command(pal cli project)"] },
    });
  });

  test("nothing to do without agent settings", () => {
    expect(leftover("retired-verb-rules").find()).toEqual([]);
  });
});

describe("a doc PAL no longer ships", () => {
  test.each([
    ["opinion-tracking-doc", "OPINION_TRACKING.md", "no longer ships"],
    ["algorithm-doc", "ALGORITHM.md", "the conditions of finished work"],
  ])("%s is removed, saying why, and the other docs stay", (id, name, why) => {
    write(at("home", "docs", name), "old");
    write(at("home", "docs", "STEERING_RULES.md"), "keep");

    expect(leftover(id).description).toStartWith(`Remove ${name} — `);
    expect(leftover(id).description).toContain(why);
    expect(cleanUp(id)).toEqual([at("home", "docs", name)]);
    expect(existsSync(at("home", "docs", "STEERING_RULES.md"))).toBe(true);
  });
});

describe("debug.log.prev", () => {
  test("becomes debug.log.1 when that slot is free", () => {
    write(at("home", "debug", "debug.log.prev"), "old");

    cleanUp("debug-log-prev");

    expect(readFileSync(at("home", "debug", "debug.log.1"), "utf-8")).toBe("old");
  });

  test("is dropped when debug.log.1 already holds newer lines", () => {
    write(at("home", "debug", "debug.log.prev"), "old");
    write(at("home", "debug", "debug.log.1"), "newer");

    cleanUp("debug-log-prev");

    expect(readFileSync(at("home", "debug", "debug.log.1"), "utf-8")).toBe("newer");
  });
});
