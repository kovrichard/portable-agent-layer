import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeDir } from "../src/bronze/bronze";
import { allEventsSince } from "../src/bronze/events";
import { readBindings } from "../src/core/project-bindings";
import { writeBinding, writeBindings } from "../src/progress/bindings";
import { buildTree, readEvents } from "../src/progress/progress-tree";
import { renameProject } from "../src/progress/project-rename";
import {
  readAllProjects,
  readProject,
  resolveProjectFromCwd,
  writeProject,
} from "../src/progress/projects";
import { fakeProject, projectsHome } from "./lib/projects-lib-fixture";

const TEST_HOME = projectsHome(import.meta.file);
const projectDir = (name: string) => resolve(storeDir("project-history"), name);
const treeFile = () => resolve(storeDir("progress-tree"), "events.jsonl");

function registered(name: string): void {
  writeProject(fakeProject({ name, path: undefined, remote: "github.com/demo/demo" }));
}

function withHistory(name: string): string {
  const line = `{"date":"2026-12-01","project":"${name}"}\n`;
  writeFileSync(resolve(projectDir(name), "history.jsonl"), line);

  return line;
}

function withTreeNode(scope: string): string {
  mkdirSync(storeDir("progress-tree"), { recursive: true });
  const line = `${JSON.stringify({
    id: "e1",
    ts: "2026-12-01T10:00:00.000Z",
    scope,
    node: "n1",
    type: "open",
    title: "parked work",
    parent: null,
  })}\n`;
  writeFileSync(treeFile(), line);

  return line;
}

describe("renameProject", () => {
  test("the record answers to the new name and keeps the old one as an alias", () => {
    registered("before");
    expect(renameProject("before", "after")).toBe("renamed");

    const project = readProject("after");
    expect(project?.name).toBe("after");
    expect(project?.aliases).toEqual(["before"]);
    expect(existsSync(projectDir("before"))).toBe(false);
  });

  test("the old name resolves to the renamed project", () => {
    registered("before");
    renameProject("before", "after");

    expect(readProject("before")?.name).toBe("after");
  });

  test("append-only history moves with the folder, its lines untouched", () => {
    registered("before");
    const line = withHistory("before");
    renameProject("before", "after");

    expect(readFileSync(resolve(projectDir("after"), "history.jsonl"), "utf-8")).toBe(
      line
    );
  });

  test("progress-tree lines keep the old scope and read under the new one", () => {
    registered("before");
    const line = withTreeNode("before");
    renameProject("before", "after");

    expect(readFileSync(treeFile(), "utf-8")).toBe(line);
    expect(buildTree("after", readEvents()).nodes.has("n1")).toBe(true);
  });

  test("the rename is logged in bronze with the old name", () => {
    registered("logged-old");
    renameProject("logged-old", "logged-new");

    const logged = allEventsSince(new Date(0)).filter(
      (event) => event.change === "renamed" && event.project === "logged-new"
    );
    expect(logged.map((event) => [event.type, event.from])).toEqual([
      ["project", "logged-old"],
    ]);
  });

  test("this machine's binding follows the new name", () => {
    const checkout = resolve(TEST_HOME, "checkout");
    mkdirSync(checkout, { recursive: true });
    registered("before");
    writeBinding("before", checkout);
    renameProject("before", "after");

    const bindings = readBindings();
    expect(bindings.after).toBe(checkout);
    expect("before" in bindings).toBe(false);
  });

  test("a machine still bound under the old name binds the new one on its next read", () => {
    const checkout = resolve(TEST_HOME, "elsewhere");
    mkdirSync(checkout, { recursive: true });
    writeProject(
      fakeProject({
        name: "after",
        aliases: ["before"],
        path: undefined,
        remote: "github.com/demo/demo",
      })
    );
    writeBindings({ before: checkout });

    const project = readAllProjects().find((p) => p.name === "after");
    expect(project?.path).toBe(checkout);
    expect(readBindings()).toEqual({ after: checkout });
    expect(resolveProjectFromCwd(checkout, readAllProjects())?.name).toBe("after");
  });

  test("renaming back to an alias undoes the rename", () => {
    registered("before");
    renameProject("before", "after");

    expect(renameProject("after", "before")).toBe("renamed");
    expect(readProject("before")?.aliases).toEqual(["after"]);
  });

  test("an alias is taken: no other project may be renamed to it", () => {
    registered("before");
    registered("other");
    renameProject("before", "after");

    expect(renameProject("other", "before")).toBe("taken");
  });

  test("an existing project's name is taken", () => {
    registered("before");
    registered("after");

    expect(renameProject("before", "after")).toBe("taken");
  });

  test("a project that does not exist is missing", () => {
    expect(renameProject("nowhere", "after")).toBe("missing");
  });

  test("a name outside the slug alphabet is invalid", () => {
    registered("before");

    expect(renameProject("before", "After!")).toBe("invalid");
  });
});
