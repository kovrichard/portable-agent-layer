import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readProject, saveProjectTickets } from "../src/progress/projects";
import { shareTicketsFrom } from "../src/progress/shared-tickets";
import type { SharedTickets } from "../src/progress/tickets";
import { projectCliHome, projectCliJson, seedProject } from "./lib/project-cli-fixture";

const home = projectCliHome(import.meta.file);
const APP = "github.com/acme/app";

const theirs: SharedTickets = {
  states: [
    {
      state: {
        at: "2026-12-18T09:00:00.000Z",
        ticket: "m4t3abcd",
        status: "open",
        text: "fix the deploy",
        since: "2026-12-18T09:00:00.000Z",
      },
      by: "Máté",
    },
  ],
  openedBy: new Map([["m4t3abcd", "Máté"]]),
};

beforeEach(() => shareTicketsFrom(() => undefined));

function seedSharedRepo(): void {
  seedProject(home(), { remote: APP });
  const p = readProject("demo");
  if (!p) throw new Error("demo missing");
  p.criteria = "- [ ] ISC-r1c0abcd: write the docs";
  saveProjectTickets(p);
  shareTicketsFrom((remote) => (remote === APP ? theirs : undefined));
}

const logLines = () =>
  readFileSync(resolve(home(), "work", "projects", "demo", "tickets.jsonl"), "utf-8")
    .trim()
    .split("\n");

describe("a project in a repository the team shares", () => {
  test("lists a teammate's ticket beside yours, with its author", async () => {
    seedSharedRepo();
    const listed = (await projectCliJson("list-isc", "demo")) as {
      iscs: { id: string; by?: string }[];
    };

    expect(readProject("demo")?.criteria).toBe(
      "- [ ] ISC-m4t3abcd: fix the deploy · by Máté\n- [ ] ISC-r1c0abcd: write the docs"
    );
    expect(listed.iscs.map((i) => [i.id, i.by])).toEqual([
      ["m4t3abcd", "by Máté"],
      ["r1c0abcd", undefined],
    ]);
  });

  test("a ticket command on your own ticket leaves theirs out of your log", async () => {
    seedSharedRepo();
    const before = logLines();
    await projectCliJson("complete-isc", "demo", "r1c0abcd");

    expect(logLines()).toHaveLength(before.length + 1);
    expect(logLines().join("\n")).not.toContain("m4t3abcd");
  });

  test("another repository's project sees none of them", () => {
    seedProject(home(), { remote: "github.com/acme/other" });
    shareTicketsFrom((remote) => (remote === APP ? theirs : undefined));

    expect(readProject("demo")?.criteria).toBeUndefined();
  });
});
