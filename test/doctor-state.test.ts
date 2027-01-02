import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { appendEvent } from "../src/bronze/events";
import {
  bindingDriftFinding,
  bindingFinding,
  stateFindings,
  syncQuarantineFindings,
  unknownSettingsKeys,
  unresolvedDependencies,
} from "../src/cli/doctor/state";
import { addOpinion, projectOpinionsContext } from "../src/opinions/adaptation-rules";
import { deleteProject, writeProject } from "../src/progress/projects";
import { fakeProject } from "./lib/projects-lib-fixture";
import { freshTestDir } from "./lib/test-home";

let HOME: string;

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = HOME;
});

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function settings(value: unknown): void {
  write(
    resolve(HOME, "memory", "pal-settings.json"),
    typeof value === "string" ? value : JSON.stringify(value)
  );
}

const IDENTITY = { identity: { ai: { name: "A" }, principal: { name: "P" } } };

function healthyHome(): void {
  write(resolve(HOME, "telos", "GOALS.md"), "# Goals\n");
  settings(IDENTITY);
}

const byId = (id: string) => stateFindings().find((f) => f.id === id);

describe("PAL's own state", () => {
  test("no TELOS fails, with the command that scaffolds it", () => {
    settings(IDENTITY);

    expect(byId("telos.missing")?.severity).toBe("fail");
    expect(byId("telos.missing")?.fix?.command).toBe("pal cli init");
  });

  test("settings that are not valid JSON fail", () => {
    healthyHome();
    settings("{ broken");

    expect(byId("settings.unreadable")?.severity).toBe("fail");
  });

  test("an incomplete identity warns", () => {
    healthyHome();
    settings({ identity: { ai: { name: "A" } } });

    expect(byId("identity")?.severity).toBe("warn");
  });

  test("an unknown settings key warns and suggests the key it was likely meant to be", () => {
    healthyHome();
    settings({ ...IDENTITY, dynamicContext: { claimChek: true } });

    const finding = byId("settings.unknown");
    expect(finding?.severity).toBe("warn");
    expect(finding?.title).toContain(
      "dynamicContext.claimChek (did you mean claimCheck?)"
    );
  });

  test("several unknown keys are one warning that names each", () => {
    healthyHome();
    settings({ ...IDENTITY, dynamicContext: { retiredOne: true, retiredTwo: true } });

    const unknown = stateFindings().filter((f) => f.id === "settings.unknown");
    expect(unknown).toHaveLength(1);
    expect(unknown[0].title).toContain("2 settings");
    expect(unknown[0].title).toContain("dynamicContext.retiredTwo");
  });

  test("a level PAL does not know warns, because it quietly counts as reactive", () => {
    healthyHome();
    settings({ ...IDENTITY, mode: { projects: { shop: "proactiv" } } });

    const finding = byId("settings.values");
    expect(finding?.severity).toBe("warn");
    expect(finding?.title).toContain(
      'mode.projects.shop must be one of "reactive", "proactive", "delivering", "autonomous"'
    );
  });

  test("keys a pending migration removes are left to that migration", () => {
    healthyHome();
    settings({ ...IDENTITY, dynamicContext: { learningDigest: true, retiredOne: true } });

    const title = byId("settings.unknown")?.title ?? "";
    expect(title).toContain("dynamicContext.retiredOne");
    expect(title).not.toContain("learningDigest");
  });

  test("valid settings raise nothing", () => {
    healthyHome();
    settings({ ...IDENTITY, dynamicContext: { claimCheck: false } });

    expect(
      stateFindings().filter((f) => f.severity === "fail" || f.severity === "warn")
    ).toEqual([]);
  });
});

describe("PAL's dependencies", () => {
  function pkgWithDeps(deps: string[], hoisted: string[]): string {
    const pkg = resolve(HOME, "global", "node_modules", "portable-agent-layer");
    write(
      resolve(pkg, "package.json"),
      JSON.stringify({ dependencies: Object.fromEntries(deps.map((d) => [d, "1"])) })
    );

    for (const name of hoisted) {
      write(
        resolve(HOME, "global", "node_modules", name, "package.json"),
        JSON.stringify({ name, main: "index.js" })
      );
      write(resolve(HOME, "global", "node_modules", name, "index.js"), "");
    }

    return pkg;
  }

  test("dependencies hoisted beside a global install count as installed", () => {
    expect(unresolvedDependencies(pkgWithDeps(["alpha"], ["alpha"]))).toEqual([]);
  });

  test("names each dependency that does not resolve", () => {
    expect(unresolvedDependencies(pkgWithDeps(["alpha", "beta"], ["alpha"]))).toEqual([
      "beta",
    ]);
  });
});

describe("the sync quarantine", () => {
  test("an empty or absent quarantine says nothing", () => {
    expect(syncQuarantineFindings(HOME)).toEqual([]);
  });

  test("unmerged copies, nested ones included, are counted with where they wait", () => {
    write(resolve(HOME, "backups/sync-quarantine/telos/GOALS.md.local"), "mine");
    write(resolve(HOME, "backups/sync-quarantine/work/projects/a/ISA.md.v3"), "theirs");
    const [finding] = syncQuarantineFindings(HOME);

    expect(finding?.severity).toBe("warn");
    expect(finding?.title).toBe(
      `2 file(s) differed from the sync account and wait unmerged in ${resolve(HOME, "backups", "sync-quarantine")}`
    );
    expect(finding?.fix?.command).toBeUndefined();
  });

  test("is part of the doctor's state checks", () => {
    write(resolve(HOME, "backups/sync-quarantine/telos/GOALS.md.local"), "mine");

    expect(stateFindings().map((f) => f.id)).toContain("sync.quarantine");
  });
});

describe("the rules of each project", () => {
  const opinion = (when: string) => ({ when, steering: "Do it so.", evidence: [] });
  const reminderOf = (dynamicChars: number, project = "shop") =>
    appendEvent("context_injected", { dynamicChars }, { session: project, project });

  test("warn for the projects whose reminder they make too long, and no other", () => {
    for (const name of ["shop", "blog", "gone"])
      writeProject(fakeProject({ name, path: undefined, remote: "r" }));
    addOpinion(opinion("Long ".repeat(40)), ["shop"]);
    addOpinion(opinion("Long too ".repeat(40)), ["shop"]);
    addOpinion(opinion("Long and gone ".repeat(40)), ["gone"]);
    addOpinion(opinion("Short"), ["blog"]);
    addOpinion(opinion("Everywhere ".repeat(40)));
    deleteProject("gone");
    expect(byId("rules.reminder")).toBeUndefined();
    reminderOf(9_800);
    const over = 9_800 + projectOpinionsContext(["shop"]).length - 10_000;

    expect(stateFindings().filter((f) => f.id === "rules.reminder")).toEqual([
      {
        id: "rules.reminder",
        severity: "warn",
        title: `The rules of project shop make its session-start reminder about ${over} characters longer than Claude Code passes on, so part of it goes missing`,
        fix: {
          say: "Retire or shorten some: `pal cli rule list --all`, then `pal cli rule retire <id>`",
        },
      },
    ]);
  });

  test("a warning from another project's session start says that it is an estimate", () => {
    writeProject(fakeProject({ name: "shop", path: undefined, remote: "r" }));
    addOpinion(opinion("Long ".repeat(40)), ["shop"]);
    reminderOf(10_000, "blog");

    expect(byId("rules.reminder")?.title).toEndWith(
      "goes missing. This is an estimate from another project's newest session start, as none is recorded here yet"
    );
  });
});

describe("project bindings", () => {
  test("a binding to a folder that is gone gets the set-path command", () => {
    const finding = bindingFinding({
      kind: "missing",
      project: "alpha",
      path: "/gone/a",
    });

    expect(finding).toMatchObject({ id: "binding.alpha", severity: "warn" });
    expect(finding.title).toBe("Project alpha points at /gone/a, which does not exist");
    expect(finding.fix).toEqual({
      say: "Point it at its checkout",
      command: "pal cli project set-path alpha <path>",
      external: false,
    });
  });

  test("a binding with no project gets the unset-path command", () => {
    const finding = bindingFinding({ kind: "orphan", project: "old", path: "/w/old" });

    expect(finding).toMatchObject({ id: "binding.old", severity: "warn" });
    expect(finding.title).toBe(
      "Binding old → /w/old names no project — renamed or deleted"
    );
    expect(finding.fix).toEqual({
      say: "Remove the binding",
      command: "pal cli project unset-path old",
      external: false,
    });
  });

  test("a binding left by a rename points the new name at the folder first", () => {
    const finding = bindingFinding({
      kind: "orphan",
      project: "old",
      path: "/w/old",
      renamedTo: "new",
    });

    expect(finding).toMatchObject({ id: "binding.old", severity: "warn" });
    expect(finding.title).toBe(
      "Binding old → /w/old names no project; new has the same remote — renamed"
    );
    expect(finding.fix).toEqual({
      say: "Bind new to the folder",
      command: "pal cli project set-path new /w/old",
      external: false,
    });
  });

  test("a file that only lost bindings its history holds gets the rebuild command", () => {
    const finding = bindingDriftFinding([
      { project: "klint", change: "unbound", path: "/w/klint" },
    ]);

    expect(finding).toMatchObject({ id: "bindings.drift", severity: "warn" });
    expect(finding?.title).toBe(
      "bindings.json differs from its history in 1 binding(s): klint"
    );
    expect(finding?.fix).toEqual({
      say: "Restore it from the history, or run `pal cli project bindings adopt` if you removed it on purpose",
      command: "pal cli project bindings rebuild",
      external: false,
    });
    expect(bindingDriftFinding([])).toBeNull();
  });

  test("a file holding a binding its history lacks gets adopt, never rebuild", () => {
    const finding = bindingDriftFinding([
      { project: "alpha", change: "bound", path: "/x" },
      { project: "klint", change: "unbound", path: "/w/klint" },
    ]);

    expect(finding?.title).toBe(
      "bindings.json differs from its history in 2 binding(s): alpha, klint"
    );
    expect(finding?.fix).toEqual({
      say: "Record the file's bindings in the history; a rebuild would drop alpha",
      command: "pal cli project bindings adopt",
      external: false,
    });
  });

  test("a collision names both projects", () => {
    const finding = bindingFinding({
      kind: "shared",
      path: "/w/t",
      projects: ["orbit", "orbit-internal"],
    });

    expect(finding.title).toContain("orbit and orbit-internal");
    expect(finding.fix?.command).toBe("pal cli project set-path orbit <path>");
  });
});

describe("unknown settings keys", () => {
  const schema = {
    type: "object",
    additionalProperties: true,
    properties: {
      section: {
        type: "object",
        additionalProperties: false,
        properties: {
          enabled: { type: "boolean" },
          rules: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: { tag: { type: "string" } },
            },
          },
        },
      },
      free: { type: "object", additionalProperties: true },
    },
  };

  test("finds keys a section does not declare, at any depth", () => {
    expect(
      unknownSettingsKeys(
        { section: { enabeld: true, rules: [{ tag: "a", tgs: "b" }] } },
        schema
      ).map((k) => k.path)
    ).toEqual(["section.enabeld", "section.rules[0].tgs"]);
  });

  test("suggests the closest declared key", () => {
    expect(
      unknownSettingsKeys({ section: { enabeld: true } }, schema)[0].suggestion
    ).toBe("enabled");
  });

  test("leaves sections that allow any key alone", () => {
    expect(unknownSettingsKeys({ anything: 1, free: { whatever: 2 } }, schema)).toEqual(
      []
    );
  });

  test("has no suggestion when nothing is close", () => {
    expect(
      unknownSettingsKeys({ section: { somethingElse: 1 } }, schema)[0].suggestion
    ).toBeUndefined();
  });
});
