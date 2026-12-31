import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSystemReminder } from "../src/context/context";
import { scopeRules } from "../src/context/mode";
import { reload } from "../src/core/settings";
import { appendEvent } from "../src/progress/progress-tree";
import { writeProject } from "../src/progress/projects";
import { fakeProject, projectsHome } from "./lib/projects-lib-fixture";
import { removeOnceReleased } from "./lib/remove-once-released";
import { outsideRepoHome } from "./lib/test-home";

const HOME = projectsHome(import.meta.file);
const FIXTURES = outsideRepoHome(import.meta.file);
const settingsFile = () => resolve(HOME, "settings.json");

beforeEach(() => {
  delete process.env.CLAUDE_PROJECT_DIR;
  removeOnceReleased(settingsFile());
  reload();
});

function checkout(name: string): string {
  const dir = resolve(FIXTURES, name);
  mkdirSync(resolve(dir, ".git"), { recursive: true });

  return dir;
}

function startIn(dir: string): void {
  process.env.CLAUDE_PROJECT_DIR = dir;
}

describe("the context a compacted session starts with", () => {
  test("carries the active work and the project here, never the other projects", () => {
    const here = checkout("mine");
    writeProject(fakeProject({ name: "mine", path: here, next: ["ship it"] }));
    writeProject(fakeProject({ name: "other", path: checkout("other") }));
    appendEvent("mine", "a", "open", { title: "Ship the lean context", parent: null });
    startIn(here);

    const lean = buildSystemReminder({ agent: "claude", lean: true });
    const full = buildSystemReminder({ agent: "claude" });

    expect(lean).toStartWith("<system-reminder>\nNow: ");
    expect(lean).toContain("## Progress tree — mine");
    expect(lean).toContain("Ship the lean context");
    expect(lean).toContain("## Project");
    expect(lean).toContain("Next: ship it");
    expect(lean).not.toContain("other");
    expect(lean).toEndWith("</system-reminder>");
    expect(full).toContain("## Active Projects");
    expect(full).toContain("other");
  });

  test("tells the time in the user's timezone, as every prompt does", () => {
    writeFileSync(
      settingsFile(),
      JSON.stringify({ identity: { principal: { timezone: "Europe/Budapest" } } })
    );
    reload();
    const here = checkout("timed");
    writeProject(fakeProject({ name: "timed", path: here }));
    startIn(here);

    expect(buildSystemReminder({ agent: "claude", lean: true })).toMatch(
      /^Now: \w{3} \d{4}-\d\d-\d\d \d\d:\d\d Europe\/Budapest$/m
    );
  });

  test("with no project here and no work recorded, only the scope rules come back", () => {
    startIn(checkout("loose"));

    expect(
      buildSystemReminder({ agent: "claude", lean: true }).split("\n").slice(2)
    ).toEqual([...scopeRules().split("\n"), "</system-reminder>"]);
  });

  test("leaves the project out when projects are switched off", () => {
    const here = checkout("quiet");
    writeProject(fakeProject({ name: "quiet", path: here }));
    appendEvent("quiet", "q", "open", { title: "Some work", parent: null });
    startIn(here);
    writeFileSync(
      settingsFile(),
      JSON.stringify({ dynamicContext: { projects: false } })
    );
    reload();

    const lean = buildSystemReminder({ agent: "claude", lean: true });
    expect(lean).toContain("Some work");
    expect(lean).not.toContain("## Project\n");
  });
});
