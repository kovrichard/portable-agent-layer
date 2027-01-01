import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { readSettingsSchema } from "../src/cli/doctor/state";
import { buildSystemReminder } from "../src/context/context";
import {
  actsUnasked,
  modeFor,
  runPassesFloor,
  runPicksTasks,
  scopeRules,
  selfCheckWording,
  waitsForPowers,
} from "../src/context/mode";
import { MODES } from "../src/core/modes";
import { assets } from "../src/core/paths";
import { raw, reload } from "../src/core/settings";
import { getPromptContext } from "../src/hooks/handlers/inject-retrieval";
import { getSteeringReminder } from "../src/opinions/steering";
import { addProject, checkout, freshBindingsHome } from "./lib/bindings-fixture";
import { answerGitAsNotACheckout } from "./lib/fake-git";

answerGitAsNotACheckout(import.meta.path);

const REACTIVE_RULE = "Change only what was asked";
const PROACTIVE_RULE = "Work for the goal behind the request";

let home: string;
let shop: string;
let blog: string;

function setMode(mode: unknown): void {
  writeFileSync(resolve(home, "settings.json"), JSON.stringify({ mode }));
  reload();
}

beforeEach(async () => {
  home = freshBindingsHome(import.meta.file);
  mkdirSync(home, { recursive: true });
  reload();
  shop = checkout("shop");
  blog = checkout("blog");
  await addProject("shop", shop);
  await addProject("blog", blog);
});

describe("the mode of a folder", () => {
  test("is reactive until the user sets one", () => {
    expect(modeFor(shop)).toBe("reactive");
  });

  test("is the machine's default when its project has none", () => {
    setMode({ default: "proactive", projects: { blog: "reactive" } });

    expect(modeFor(shop)).toBe("proactive");
    expect(modeFor(checkout("unregistered"))).toBe("proactive");
  });

  test("is the project's own over the default, in every folder of the project", () => {
    setMode({ default: "reactive", projects: { shop: "proactive" } });

    expect(modeFor(shop)).toBe("proactive");
    expect(modeFor(resolve(shop, "src"))).toBe("proactive");
    expect(modeFor(blog)).toBe("reactive");
  });

  test("falls back to reactive when the settings file holds a mode PAL does not know", () => {
    setMode({ default: "proactive", projects: { shop: "proactiv", blog: "toString" } });

    expect(modeFor(shop)).toBe("reactive");
    expect(modeFor(blog)).toBe("reactive");
  });
});

describe("the levels above proactive", () => {
  test("act exactly as proactive does until their powers open", () => {
    const actsAt = (mode: string) => {
      setMode({ projects: { shop: mode } });

      return {
        scope: scopeRules(shop),
        checks: selfCheckWording(shop),
        picks: runPicksTasks(shop),
        passes: runPassesFloor(shop),
        unasked: actsUnasked(raw(), "shop"),
      };
    };

    expect(actsAt("delivering")).toEqual(actsAt("proactive"));
    expect(actsAt("autonomous")).toEqual(actsAt("proactive"));
    expect(actsAt("reactive")).not.toEqual(actsAt("proactive"));
  });

  test("are the only ones that wait for a power", () => {
    expect(MODES.filter(waitsForPowers)).toEqual(["delivering", "autonomous"]);
  });

  test("are values the settings file accepts", () => {
    const mode = readSettingsSchema()?.properties?.mode.properties;

    expect(mode?.default.enum).toEqual([...MODES]);
    expect(mode?.projects.additionalProperties).toMatchObject({ enum: [...MODES] });
  });
});

describe("what a session is told", () => {
  const session = (dir: string, lean = false) => {
    process.env.CLAUDE_PROJECT_DIR = dir;

    return buildSystemReminder({ agent: "claude", lean });
  };

  test.each([false, true])(
    "each project gets its own scope rules and never the other's (after a compaction: %p)",
    (lean) => {
      setMode({ projects: { shop: "proactive" } });

      expect(session(shop, lean)).toContain(PROACTIVE_RULE);
      expect(session(shop, lean)).not.toContain(REACTIVE_RULE);
      expect(session(blog, lean)).toContain(REACTIVE_RULE);
      expect(session(blog, lean)).not.toContain(PROACTIVE_RULE);
    }
  );

  test("the scope rules lead, so an agent that cuts long hook output still shows them", () => {
    writeFileSync(resolve(home, "long.md"), "x".repeat(9000));
    writeFileSync(
      resolve(home, "settings.json"),
      JSON.stringify({
        mode: { default: "proactive" },
        loadAtStartup: { files: [resolve(home, "long.md")] },
      })
    );
    reload();
    const text = session(shop);

    expect(text.length).toBeGreaterThan(9000);
    expect(text.slice(0, 2000)).toContain(scopeRules(shop));
  });

  test("the file every project shares names neither mode's scope rule", () => {
    const shared = readFileSync(resolve(assets.palDocs(), "STEERING_RULES.md"), "utf-8");

    expect(shared).toContain("Never assert without verification");
    expect(shared).not.toContain("Minimal scope");
    expect(shared).not.toContain("Cleanup on touch");
    expect(shared).not.toContain(PROACTIVE_RULE);
  });
});

describe("the self-checks of a prompt", () => {
  const PROMPT = "plan the refactor of the broken parser, delete it, test it, commit it";
  const checksIn = (dir: string) =>
    getSteeringReminder(PROMPT, selfCheckWording(dir)) ?? "";

  test("keep their reactive wording by default", () => {
    expect(checksIn(shop)).toBe(getSteeringReminder(PROMPT) ?? "");
    expect(checksIn(shop)).toContain("surgical");
  });

  test("lose every reactive wording in a proactive project", () => {
    setMode({ projects: { shop: "proactive" } });

    for (const prompt of ["broken parser", "refactor it", "plan it", "commit it"]) {
      const check = getSteeringReminder(prompt, selfCheckWording(shop)) ?? "";

      expect(check).toStartWith("<system-reminder>");
      expect(check).not.toBe(getSteeringReminder(prompt) ?? "");
      expect(check).not.toMatch(/surgical|what was asked|explicit go-ahead|requested/);
    }
  });

  test("reach the prompt in the wording of the session's project", async () => {
    setMode({ projects: { shop: "proactive" } });
    const promptIn = (dir: string) => {
      process.env.CLAUDE_PROJECT_DIR = dir;

      return getPromptContext("commit it");
    };

    expect(await promptIn(shop)).toContain("Commit each step that can be undone");
    expect(await promptIn(blog)).toContain("Only do it if it was asked");
  });

  test("leave the user's own check alone, even under a shipped tag", () => {
    const rules = [{ tag: "planning", pattern: "plan", snippet: "Mine." }];
    writeFileSync(
      resolve(home, "settings.json"),
      JSON.stringify({
        mode: { default: "proactive" },
        steering: { disable: ["planning"], rules },
      })
    );
    reload();

    expect(getSteeringReminder("plan it", selfCheckWording(shop))).toContain("- Mine.");
  });

  test("still ask before pushing and before anything irreversible", () => {
    setMode({ projects: { shop: "proactive" } });
    const check = (prompt: string) => getSteeringReminder(prompt, selfCheckWording(shop));

    expect(check("commit it")).toContain("push or open a PR only when it was asked");
    expect(check("delete it")).toBe(getSteeringReminder("delete it"));
    expect(check("the api key")).toBe(getSteeringReminder("the api key"));
    expect(check("test it")).toBe(getSteeringReminder("test it"));
  });
});
