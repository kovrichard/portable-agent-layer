import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { storeDir } from "../src/bronze/bronze";
import { allEventsSince } from "../src/bronze/events";
import { readProject } from "../src/progress/projects";
import { projectCli, projectCliHome, seedProject } from "./lib/project-cli-fixture";

const home = projectCliHome(import.meta.file);

function renamedDemo(): void {
  seedProject(home(), { remote: "github.com/demo/demo" });
}

describe("pal cli project rename", () => {
  test("renames and reports both names", async () => {
    renamedDemo();
    const run = await projectCli("rename", "demo", "renamed-demo");

    expect(run.code).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual({
      renamed: true,
      from: "demo",
      to: "renamed-demo",
    });
  });

  test("refuses a name another project goes by", async () => {
    renamedDemo();
    seedProject(home(), { name: "other", remote: "github.com/demo/other" });
    const run = await projectCli("rename", "other", "demo");
    await projectCli("rename", "demo", "renamed-demo");
    const afterRename = await projectCli("rename", "other", "demo");

    expect(run.code).toBe(1);
    expect(afterRename.stderr).toContain("former name");
  });

  test("a former name cannot register a new project", async () => {
    renamedDemo();
    await projectCli("rename", "demo", "renamed-demo");
    const run = await projectCli("create", "demo", "--path", home());

    expect(run.code).toBe(1);
    expect(run.stderr).toContain('former name of project "renamed-demo"');
  });

  test("commands given a former name write under the current one", async () => {
    renamedDemo();
    await projectCli("rename", "demo", "renamed-demo");
    const since = new Date();
    await projectCli("add-decision", "demo", "Kept", "a reason");
    await projectCli("add-isc", "demo", "--title", "Something", "do something");

    const stamped = allEventsSince(since).map((event) => event.project);
    expect(stamped.length).toBeGreaterThan(0);
    expect(stamped).not.toContain("demo");
    expect(existsSync(resolve(storeDir("project-history"), "demo"))).toBe(false);
    expect(readProject("renamed-demo")?.decisions).toContain("Kept");
  });
});
