import { describe, expect, spyOn, test } from "bun:test";
import * as syncTrigger from "../src/hooks/lib/sync-trigger";
import { appendEvent } from "../src/progress/progress-tree";
import { readProject } from "../src/progress/projects";
import { setIscStatus } from "../src/tools/control-room/writes";
import {
  commitmentEvents,
  projectCli,
  projectCliHome,
  projectCliJson,
  SEEDED_AT,
  seedLegacyProject,
  seedProject,
} from "./lib/project-cli-fixture";

const home = projectCliHome(import.meta.file);
const today = () => new Date().toISOString().slice(0, 10);

function seed(criteria?: string, changelog?: string): void {
  seedProject(home(), { criteria, changelog });
}

/** Shapes only a hand-edited ISA.md holds: a closed ticket in Criteria, a retired one under Archived. */
function seedLegacy(criteria?: string, changelog?: string): void {
  seedLegacyProject(home(), { criteria, changelog });
}

function stored() {
  const p = readProject("demo");
  if (!p) throw new Error("demo project missing");

  return p;
}

function expectTouched(): void {
  const updated = stored().updated;
  expect(updated).not.toBe(SEEDED_AT);
  expect(Date.now() - Date.parse(updated)).toBeLessThan(60_000);
}

function expectUntouched(criteria?: string): void {
  expect(stored().updated).toBe(SEEDED_AT);

  if (criteria !== undefined) expect(stored().criteria).toBe(criteria);
}

const REMINDER =
  "Surface the `announce` line to the user verbatim, on its own line. Every ISC you open MUST be announced with the 🎟️ ticket marker, in any response mode — omitting it is a defect.";

/** Math.random drawing the id k7m2 (alphabet positions 19, 7, 20, 2), then repeating. */
function drawingK7m2() {
  const positions = [19, 7, 20, 2];
  let i = 0;

  return spyOn(Math, "random").mockImplementation(
    () => ((positions[i++ % positions.length] as number) + 0.5) / 32
  );
}

describe("add-isc", () => {
  test("opens a new ISC under a random id and tells the agent to announce it", async () => {
    seed();
    const random = drawingK7m2();
    const run = await projectCli("add-isc", "demo", "ship", "it");
    random.mockRestore();

    expect(run.stdout).toBe(
      JSON.stringify(
        {
          added: true,
          id: "k7m2",
          title: "ship it",
          announce: "🎟️ ISC #k7m2 — ship it",
          reminder: REMINDER,
        },
        null,
        2
      )
    );
    expect(stored().criteria).toBe("- [ ] ISC-k7m2: ship it");
    expectTouched();
    expect(commitmentEvents(home())).toEqual([
      { iscProject: "demo", isc: "k7m2", outcome: "opened", surface: "cli" },
    ]);
  });

  test("appends after the existing lines, next to the old numbered ones", async () => {
    seed("- [ ] ISC-1: first\n\n", "### Archived 2026-01-01\n- [x] ISC-5: old");
    const random = drawingK7m2();
    const out = await projectCliJson("add-isc", "demo", "  next one  ");
    random.mockRestore();

    expect(out).toMatchObject({ id: "k7m2", title: "next one" });
    expect(stored().criteria).toBe("- [ ] ISC-1: first\n- [ ] ISC-k7m2: next one");
  });

  test("stores a multi-line title on one line", async () => {
    seed();
    const random = drawingK7m2();
    await projectCliJson("add-isc", "demo", "first\nsecond");
    random.mockRestore();

    expect(stored().criteria).toBe(String.raw`- [ ] ISC-k7m2: first\nsecond`);
  });

  test("a blank title is a usage error and writes nothing", async () => {
    seed("- [ ] ISC-1: first");
    const run = await projectCli("add-isc", "demo", "   ");

    expect(run.code).toBe(1);
    expect(run.stderr).toContain("error: <title...> is empty");
    expectUntouched("- [ ] ISC-1: first");
  });

  test("an unknown project exits 1 with a pointer to list", async () => {
    const run = await projectCli("add-isc", "nope", "x");

    expect(run).toEqual({
      code: 1,
      stdout: "",
      stderr: `No project named "nope". Run 'list' to see registered projects.\n`,
    });
  });
});

describe("complete-isc", () => {
  test("moves the line into a dated archive in the Changelog", async () => {
    seed("- [ ] ISC-1: ship it\n- [ ] ISC-2: later");

    expect(await projectCliJson("complete-isc", "demo", "1")).toEqual({
      checked: true,
      id: "1",
      archived: true,
    });
    expect(stored().criteria).toBe("- [ ] ISC-2: later");
    expect(stored().changelog).toBe(`### Archived ${today()}\n- [x] ISC-1: ship it`);
    expectTouched();
    expect(commitmentEvents(home())).toEqual([
      { iscProject: "demo", isc: "1", outcome: "kept", surface: "cli" },
    ]);
  });

  test("an already archived ISC is reported as done and left alone", async () => {
    seed("- [ ] ISC-2: later", "### Archived 2026-01-01\n- [x] ISC-1: done");

    expect(await projectCliJson("complete-isc", "demo", "1")).toEqual({
      checked: true,
      id: "1",
      alreadyDone: true,
    });
    expectUntouched("- [ ] ISC-2: later");
    expect(commitmentEvents(home())).toEqual([]);
  });

  test("a missing ISC exits 1 naming the project", async () => {
    seed("- [ ] ISC-1: ship it");
    const run = await projectCli("complete-isc", "demo", "9");

    expect(run.code).toBe(1);
    expect(run.stderr).toBe(`ISC-9 not found in project "demo"\n`);
    expect(run.stdout).toBe("");
  });

  test.each<[string, string, string[]]>([
    ["complete-isc", "0", []],
    ["complete-isc", "1.5", []],
    ["complete-isc", "k7-m2", []],
    ["edit-isc", "0", ["new"]],
    ["retire-isc", "0", []],
  ])("%s with id %p is a usage error", async (command, id, text) => {
    seed("- [ ] ISC-1: ship it");
    const run = await projectCli(command, "demo", id, ...text);

    expect(run.code).toBe(1);
    expect(run.stderr).toContain(
      `error: <id> must be an ISC id like k7m2 or 151, got "${id}"`
    );
    expectUntouched("- [ ] ISC-1: ship it");
  });
});

describe("reopen-isc", () => {
  test("pulls an archived ISC back into Criteria as open", async () => {
    seed("- [ ] ISC-2: later", "### Archived 2026-01-01\n- [x] ISC-1: done");

    expect(await projectCliJson("reopen-isc", "demo", "1")).toEqual({
      checked: false,
      id: "1",
    });
    expect(stored().criteria).toBe("- [ ] ISC-2: later\n- [ ] ISC-1: done");
    expectTouched();
    expect(commitmentEvents(home())).toEqual([
      { iscProject: "demo", isc: "1", outcome: "reopened", surface: "cli" },
    ]);
  });

  test("an open ISC is reported as already open and left alone", async () => {
    seed("- [ ] ISC-1: open");

    expect(await projectCliJson("reopen-isc", "demo", "1")).toEqual({
      checked: false,
      id: "1",
      alreadyOpen: true,
    });
    expectUntouched("- [ ] ISC-1: open");
    expect(commitmentEvents(home())).toEqual([]);
  });

  test("a missing ISC exits 1 naming the project", async () => {
    seed("- [ ] ISC-1: open");
    const run = await projectCli("reopen-isc", "demo", "4");

    expect(run.code).toBe(1);
    expect(run.stderr).toBe(`ISC-4 not found in project "demo"\n`);
  });
});

describe("list-isc", () => {
  const criteria = "- [ ] ISC-1: open one";
  const changelog =
    "### Archived 2026-01-01\n- [x] ISC-2: done first\n- [x] ISC-3: done\n\n### Retired 2026-01-01\n- [~] ISC-4: dropped";
  const open = { id: "1", text: "open one", status: "open" };
  const done = [
    { id: "2", text: "done first", status: "done" },
    { id: "3", text: "done", status: "done" },
  ];
  const retired = { id: "4", text: "dropped", status: "retired" };
  const counts = { name: "demo", total: 4, open: 1, done: 2, retired: 1 };

  test.each([
    [[], [open]],
    [["--all"], [open, ...done, retired]],
    [["--closed"], done],
    [["--retired"], [retired]],
  ])("flags %p select their ISCs", async (flags, iscs) => {
    seed(criteria, changelog);

    expect(await projectCliJson("list-isc", "demo", ...flags)).toEqual({
      ...counts,
      iscs,
    });
  });

  test("two selection flags cannot be combined", async () => {
    seed(criteria, changelog);
    const run = await projectCli("list-isc", "demo", "--all", "--closed");

    expect(run.code).toBe(1);
    expect(run.stderr).toContain(
      "error: --all and --closed cannot be combined; pick one"
    );
  });
});

describe("show-isc", () => {
  test.each([
    ["1", "open", "open one"],
    ["k7m2", "done", "archived one"],
  ])("prints ISC-%p from wherever it lives", async (id, status, text) => {
    seed(
      "- [ ] ISC-1: open one",
      "### Archived 2026-01-01\n- [x] ISC-K7M2: archived one"
    );

    expect(await projectCliJson("show-isc", "demo", `ISC-${id}`)).toEqual({
      name: "demo",
      id,
      status,
      text,
      nodes: [],
    });
  });

  test("lists the nodes that worked on it, by its id or an old number naming it alone", async () => {
    seed("- [ ] ISC-k7m2: open one");
    appendEvent("demo", "n1", "open", { title: "First go", parent: null });
    appendEvent("demo", "n1", "attach", { kind: "isc", ref: "k7m2" });
    appendEvent("demo", "n1", "done", {});
    appendEvent("demo", "n2", "open", { title: "Other work", parent: null });

    expect((await projectCliJson("show-isc", "demo", "k7m2")).nodes).toEqual([
      { node: "n1", title: "First go", status: "done" },
    ]);
  });

  test("a missing ISC exits 1", async () => {
    seed("- [ ] ISC-1: open one");
    const run = await projectCli("show-isc", "demo", "2");

    expect(run.code).toBe(1);
    expect(run.stderr).toBe(`ISC-2 not found in project "demo".\n`);
  });
});

describe("retire-isc", () => {
  test("files the ISC under a dated Retired heading as [~]", async () => {
    seed("- [ ] ISC-1: stale\n- [ ] ISC-2: keep");

    expect(await projectCliJson("retire-isc", "demo", "1")).toEqual({
      retired: true,
      id: "1",
      supersededBy: null,
      archived: true,
    });
    expect(stored().criteria).toBe("- [ ] ISC-2: keep");
    expect(stored().changelog).toBe(`### Retired ${today()}\n- [~] ISC-1: stale`);
    expectTouched();
    expect(commitmentEvents(home())).toEqual([
      { iscProject: "demo", isc: "1", outcome: "dropped", surface: "cli" },
    ]);
  });

  test("--by names the superseding ISC on the archived line", async () => {
    seed("- [ ] ISC-1: stale\n- [ ] ISC-2: keep");

    expect(await projectCliJson("retire-isc", "demo", "1", "--by", "2")).toMatchObject({
      supersededBy: "2",
    });
    expect(stored().changelog).toBe(
      `### Retired ${today()}\n- [~] ISC-1: stale (superseded by ISC-2)`
    );
  });

  test("an already retired ISC is reported and left alone", async () => {
    seed("- [ ] ISC-2: keep", "### Retired 2026-01-01\n- [~] ISC-1: stale");

    expect(await projectCliJson("retire-isc", "demo", "1")).toEqual({
      retired: true,
      id: "1",
      alreadyRetired: true,
    });
    expectUntouched("- [ ] ISC-2: keep");
    expect(commitmentEvents(home())).toEqual([]);
  });

  test("another retired ISC does not count as this one", async () => {
    seed("- [ ] ISC-1: stale", "### Retired 2026-01-01\n- [~] ISC-2: other");

    expect(await projectCliJson("retire-isc", "demo", "1")).toMatchObject({
      archived: true,
    });
  });

  test("an ISC archived as done is not open to retire", async () => {
    seed("", "### Archived 2026-01-01\n- [x] ISC-1: done");
    const run = await projectCli("retire-isc", "demo", "1");

    expect(run.code).toBe(1);
    expect(run.stderr).toBe(`ISC-1 not found in project "demo"\n`);
  });

  test("--by must be an ISC id", async () => {
    seed("- [ ] ISC-1: stale");
    const run = await projectCli("retire-isc", "demo", "1", "--by", "0");

    expect(run.code).toBe(1);
    expect(run.stderr).toContain(
      `error: --by must be an ISC id like k7m2 or 151, got "0"`
    );
    expectUntouched("- [ ] ISC-1: stale");
  });
});

describe("edit-isc", () => {
  test("rewrites an open ISC in Criteria and returns the old text", async () => {
    seed("- [ ] ISC-1: old words\n- [ ] ISC-10: neighbour");

    expect(await projectCliJson("edit-isc", "demo", "1", "new", "words")).toEqual({
      edited: true,
      id: "1",
      status: "open",
      previous: "old words",
      text: "new words",
    });
    expect(stored().criteria).toBe("- [ ] ISC-1: new words\n- [ ] ISC-10: neighbour");
    expectTouched();
  });

  test("keeps the box of an archived ISC and leaves Criteria alone", async () => {
    seed(
      "- [ ] ISC-2: open",
      "### Archived 2026-01-01\n- [x] ISC-1: done\n\n### Retired 2026-01-01\n- [~] ISC-3: gone"
    );

    expect(await projectCliJson("edit-isc", "demo", "3", "line\ntwo")).toMatchObject({
      status: "retired",
    });
    expect(stored().criteria).toBe("- [ ] ISC-2: open");
    expect(stored().changelog).toBe(
      String.raw`### Archived 2026-01-01
- [x] ISC-1: done

### Retired 2026-01-01
- [~] ISC-3: line\ntwo`
    );
  });

  test("blank text is a usage error", async () => {
    seed("- [ ] ISC-1: old");
    const run = await projectCli("edit-isc", "demo", "1", " ");

    expect(run.code).toBe(1);
    expect(run.stderr).toContain("error: <text...> is empty");
    expectUntouched("- [ ] ISC-1: old");
  });

  test("a missing ISC exits 1", async () => {
    seed("- [ ] ISC-1: old");
    const run = await projectCli("edit-isc", "demo", "2", "new");

    expect(run.code).toBe(1);
    expect(run.stderr).toBe(`ISC-2 not found in project "demo".\n`);
  });
});

describe("tickets written before the log", () => {
  const imported = (status: string, text: string) =>
    new RegExp(String.raw`^- \[${status}\] ISC-[0-9a-z]{6}: ${text}$`);

  test("read under new ids, a closed one in Criteria archived on the project's first day", () => {
    seedLegacy("- [x] ISC-1: done\n-  [X]  ISC-2: shouty\n- [ ] ISC-3: open");
    const [heading, ...closed] = (stored().changelog ?? "").split("\n");

    expect(stored().criteria).toMatch(imported(" ", "open"));
    expect(heading).toBe("### Archived 2026-05-04");
    expect(closed).toEqual([
      expect.stringMatching(imported("x", "done")),
      expect.stringMatching(imported("x", "shouty")),
    ]);
    expect(stored().oldIscNumbers?.["2"]).toEqual([
      expect.stringMatching(/^[0-9a-z]{6}$/),
    ]);
  });

  test("answer to their old number", async () => {
    seedLegacy("- [ ] ISC-7: ship it");
    const [ticket] = stored().oldIscNumbers?.["7"] ?? [];

    expect(await projectCliJson("complete-isc", "demo", "7")).toMatchObject({
      id: ticket,
      archived: true,
    });
    expect(stored().changelog).toBe(
      `### Archived ${today()}\n- [x] ISC-${ticket}: ship it`
    );
  });

  test("an old number that named two tasks is refused, naming both", async () => {
    seedLegacy(
      "- [ ] ISC-7: ship it",
      "### Archived 2026-01-01\n- [x] ISC-7: other task"
    );
    const both = stored().oldIscNumbers?.["7"] ?? [];
    const run = await projectCli("complete-isc", "demo", "7");

    expect(both).toHaveLength(2);
    expect(run.code).toBe(1);
    expect(run.stderr).toContain(`ISC-${both[0]}`);
    expect(run.stderr).toContain(`ISC-${both[1]}`);
  });
});

describe("a ticket change starts a sync", () => {
  function syncStarts() {
    return spyOn(syncTrigger, "startSyncIfDue").mockImplementation(() => false);
  }

  test.each([
    [["add-isc", "demo", "new one"]],
    [["edit-isc", "demo", "1", "reworded"]],
    [["complete-isc", "demo", "1"]],
    [["retire-isc", "demo", "1"]],
  ])("%p starts one", async (args) => {
    seed("- [ ] ISC-1: open");
    const sync = syncStarts();

    await projectCliJson(...args);

    expect(sync.mock.calls).toEqual([["ticket"]]);
    sync.mockRestore();
  });

  test("reopen-isc starts one", async () => {
    seed("", "- [x] ISC-1: done");
    const sync = syncStarts();

    await projectCliJson("reopen-isc", "demo", "1");

    expect(sync.mock.calls).toEqual([["ticket"]]);
    sync.mockRestore();
  });

  test("closing and reopening from the control room start one each", () => {
    seed("- [ ] ISC-1: open");
    const sync = syncStarts();

    setIscStatus("demo", "1", true);
    setIscStatus("demo", "1", true);
    setIscStatus("demo", "1", false);

    expect(sync.mock.calls).toEqual([["ticket"], ["ticket"]]);
    sync.mockRestore();
  });

  test.each([
    [["list-isc", "demo"]],
    [["show-isc", "demo", "1"]],
    [["complete-isc", "demo", "2"]],
  ])("%p changes nothing and starts none", async (args) => {
    seed("- [ ] ISC-1: open", "- [x] ISC-2: done");
    const sync = syncStarts();

    await projectCliJson(...args);

    expect(sync).not.toHaveBeenCalled();
    sync.mockRestore();
  });
});

describe("help", () => {
  test("lists every ISC command with its arguments and summary", async () => {
    const { stdout } = await projectCli("--help");

    for (const [usage, summary] of [
      ["add-isc <name> <title...>", "Append a new open ISC to Criteria"],
      ["complete-isc <name> <id>", "Mark ISC-N as done"],
      ["reopen-isc <name> <id>", "Reopen ISC-N (mark not done)"],
      ["list-isc <name>", "List open ISCs (default), or the closed or retired ones"],
      ["show-isc <name> <id>", "Print one ISC's full text"],
      [
        "edit-isc <name> <id> <text...>",
        "Rewrite ISC-N's text, keeping its id and state",
      ],
      ["retire-isc <name> <id>", "Close ISC-N as no longer valid, not as done"],
      ["scaffold-task-isa <title...>", "Create a one-shot task ISA in work/tasks/"],
      ["complete-task-isa <slug>", "Mark a task ISA as complete"],
    ]) {
      expect(stdout).toMatch(
        new RegExp(`${RegExp.escape(usage)} +${RegExp.escape(summary)}`)
      );
    }
  });

  test.each([
    [
      "list-isc",
      ["--all +Open, done and retired", "--closed +Done only", "--retired +Retired only"],
    ],
    ["retire-isc", ["--by <id> +The ISC that supersedes it"]],
  ])("%s documents its options", async (command, options) => {
    const { stdout } = await projectCli(command, "--help");

    for (const option of options) expect(stdout).toMatch(new RegExp(option));
  });
});
