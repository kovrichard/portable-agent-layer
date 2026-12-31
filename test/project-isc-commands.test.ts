import { describe, expect, spyOn, test } from "bun:test";
import * as syncTrigger from "../src/hooks/lib/sync-trigger";
import { appendEvent, readTree } from "../src/progress/progress-tree";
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
  "Surface the `announce` line to the user verbatim, on its own line. Every ticket or idea you add MUST be announced with its marker, in any response mode — omitting it is a defect.";

/** Math.random drawing the id k7m2 (alphabet positions 19, 7, 20, 2), then repeating. */
function drawingK7m2() {
  const positions = [19, 7, 20, 2];
  let i = 0;

  return spyOn(Math, "random").mockImplementation(
    () => ((positions[i++ % positions.length] as number) + 0.5) / 32
  );
}

function openNode(id = "n1", title = "Current work"): void {
  appendEvent("demo", id, "open", { title, parent: null });
}

const attachedTickets = (node: string) =>
  readTree("demo")
    .nodes.get(node)
    ?.artifacts.filter((a) => a.kind === "isc")
    .map((a) => a.ref);

describe("add-isc", () => {
  test("opens a new ISC under a random id and tells the agent to announce it", async () => {
    seed();
    openNode();
    const random = drawingK7m2();
    const run = await projectCli("add-isc", "demo", "--title", "Ship it", "ship", "it");
    random.mockRestore();

    expect(run.stdout).toBe(
      JSON.stringify(
        {
          added: true,
          id: "k7m2k7m2",
          title: "Ship it",
          progressNode: "Current work [n1]",
          announce: "🎟️ ISC #k7m2 — Ship it",
          reminder: REMINDER,
        },
        null,
        2
      )
    );
    expect(stored().criteria).toBe("- [ ] ISC-k7m2k7m2: **Ship it** ship it");
    expectTouched();
    expect(commitmentEvents(home())).toEqual([
      { iscProject: "demo", isc: "k7m2k7m2", outcome: "opened", surface: "cli" },
    ]);
  });

  test("appends after the existing lines, next to the old numbered ones", async () => {
    seed("- [ ] ISC-1: first\n\n", "### Archived 2026-01-01\n- [x] ISC-5: old");
    openNode();
    const random = drawingK7m2();
    const out = await projectCliJson(
      "add-isc",
      "demo",
      "--title",
      " Next ",
      "  next one  "
    );
    random.mockRestore();

    expect(out).toMatchObject({ id: "k7m2k7m2", title: "Next" });
    expect(stored().criteria).toBe(
      "- [ ] ISC-1: first\n- [ ] ISC-k7m2k7m2: **Next** next one"
    );
  });

  test("stores a multi-line text on one line", async () => {
    seed();
    openNode();
    const random = drawingK7m2();
    await projectCliJson("add-isc", "demo", "--title", "Two lines", "first\nsecond");
    random.mockRestore();

    expect(stored().criteria).toBe(
      String.raw`- [ ] ISC-k7m2k7m2: **Two lines** first\nsecond`
    );
  });

  test("a blank text is a usage error and writes nothing", async () => {
    seed("- [ ] ISC-1: first");
    openNode();
    const run = await projectCli("add-isc", "demo", "--title", "Blank", "   ");

    expect(run.code).toBe(1);
    expect(run.stderr).toContain("error: <text...> is empty");
    expectUntouched("- [ ] ISC-1: first");
  });

  test.each([
    [[], "add-isc needs --title: a name of at most 8 words"],
    [["--title", "  "], "add-isc needs --title: a name of at most 8 words"],
    [
      ["--title", "one two three four five six seven eight nine"],
      "--title has 9 words; a ticket title is at most 8",
    ],
  ])("title %p is refused and writes nothing", async (title, message) => {
    seed("- [ ] ISC-1: first");
    openNode();
    const run = await projectCli("add-isc", "demo", ...title, "the text");

    expect(run).toMatchObject({ code: 1, stderr: `${message}\n` });
    expectUntouched("- [ ] ISC-1: first");
    expect(attachedTickets("n1")).toEqual([]);
  });

  test("a title of eight words is accepted", async () => {
    seed();
    openNode();
    const title = "one two three four five six seven eight";

    expect(await projectCliJson("add-isc", "demo", "--title", title, "x")).toMatchObject({
      title,
    });
  });

  test("attaches the ticket to the active node by default", async () => {
    seed();
    openNode("n1", "Older");
    openNode("n2", "Newer");
    const { id } = await projectCliJson("add-isc", "demo", "--title", "T", "x");

    expect(attachedTickets("n2")).toEqual([String(id)]);
    expect(attachedTickets("n1")).toEqual([]);
  });

  test("--attach-to attaches it to the node it names, by id prefix", async () => {
    seed();
    openNode("abc123", "Named");
    openNode("n2", "Active");
    const out = await projectCliJson(
      "add-isc",
      "demo",
      "--title",
      "T",
      "--attach-to",
      "abc",
      "x"
    );

    expect(out.progressNode).toBe("Named [abc123]");
    expect(attachedTickets("abc123")).toEqual([String(out.id)]);
    expect(attachedTickets("n2")).toEqual([]);
  });

  test.each([
    [["--attach-to", " "], "--attach-to needs a progress node id"],
    [["--attach-to", "nope"], `No single progress node matches "nope" in demo`],
  ])("%p is refused and writes nothing", async (flag, message) => {
    seed("- [ ] ISC-1: first");
    openNode();
    const run = await projectCli("add-isc", "demo", "--title", "T", ...flag, "x");

    expect(run).toMatchObject({ code: 1, stderr: `${message}\n` });
    expectUntouched("- [ ] ISC-1: first");
  });

  test("with no active node and no --attach-to it is refused", async () => {
    seed("- [ ] ISC-1: first");
    const run = await projectCli("add-isc", "demo", "--title", "T", "x");

    expect(run).toMatchObject({
      code: 1,
      stderr:
        "No active progress node in demo; pass --attach-to <node>, or open or enter one first\n",
    });
    expectUntouched("- [ ] ISC-1: first");
  });

  test("an unknown project exits 1 with a pointer to list", async () => {
    const run = await projectCli("add-isc", "nope", "--title", "T", "x");

    expect(run).toEqual({
      code: 1,
      stdout: "",
      stderr: `No project named "nope". Run 'list' to see registered projects.\n`,
    });
  });
});

describe("add-isc --idea", () => {
  test("notes an idea: announced as one, kept out of the open list, and no commitment", async () => {
    seed("- [ ] ISC-1: open one");
    openNode();
    const random = drawingK7m2();
    const added = await projectCliJson(
      "add-isc",
      "demo",
      "--idea",
      "--title",
      "Maybe later",
      "an idea"
    );
    random.mockRestore();

    expect(added).toMatchObject({ idea: true, announce: "💡 Idea #k7m2 — Maybe later" });
    expect(stored().criteria).toBe(
      "- [ ] ISC-1: open one\n- [?] ISC-k7m2k7m2: **Maybe later** an idea"
    );
    expect(await projectCliJson("list-isc", "demo")).toMatchObject({
      open: 1,
      ideas: 1,
      iscs: [{ id: "1" }],
    });
    expect(commitmentEvents(home())).toEqual([]);
  });
});

describe("promote-isc", () => {
  test("turns an idea into an open ticket with the same id, and that is the commitment", async () => {
    seed("- [?] ISC-k7m2: maybe later");

    expect(await projectCliJson("promote-isc", "demo", "k7m2")).toEqual({
      promoted: true,
      id: "k7m2",
    });
    expect(stored().criteria).toBe("- [ ] ISC-k7m2: maybe later");
    expect(commitmentEvents(home())).toEqual([
      { iscProject: "demo", isc: "k7m2", outcome: "opened", surface: "cli" },
    ]);
  });

  test("an open ticket is not an idea, so it is refused and left alone", async () => {
    seed("- [ ] ISC-k7m2: already open");
    const run = await projectCli("promote-isc", "demo", "k7m2");

    expect(run.code).toBe(1);
    expect(run.stderr).toBe(`ISC-k7m2 is not an idea in project "demo"\n`);
    expectUntouched("- [ ] ISC-k7m2: already open");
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
  const criteria = "- [ ] ISC-1: open one\n- [?] ISC-6: maybe later";
  const changelog =
    "### Archived 2026-01-01\n- [x] ISC-2: done first\n- [x] ISC-3: done\n\n### Retired 2026-01-01\n- [~] ISC-4: dropped";
  const open = { id: "1", text: "open one", status: "open", shown: "1" };
  const done = [
    { id: "2", text: "done first", status: "done", shown: "2" },
    { id: "3", text: "done", status: "done", shown: "3" },
  ];
  const retired = { id: "4", text: "dropped", status: "retired", shown: "4" };
  const idea = { id: "6", text: "maybe later", status: "idea", shown: "6" };
  const counts = { name: "demo", total: 4, open: 1, done: 2, retired: 1, ideas: 1 };

  test.each([
    [[], [open]],
    [["--all"], [open, ...done, retired, idea]],
    [["--closed"], done],
    [["--retired"], [retired]],
    [["--ideas"], [idea]],
  ])("flags %p select their ISCs", async (flags, iscs) => {
    seed(criteria, changelog);

    expect(await projectCliJson("list-isc", "demo", ...flags)).toEqual({
      ...counts,
      iscs,
    });
  });

  test("names each ticket by its whole id, shown by its shortest start of four or more that no other ticket shares", async () => {
    seed(
      "- [ ] ISC-k7m2p3xa: one\n- [ ] ISC-r2d4k9pa: two\n- [ ] ISC-w90h: old",
      "### Archived 2026-01-01\n- [x] ISC-r2d4mm7c: three\n- [x] ISC-w90hx3qa: four"
    );
    const listed = (await projectCliJson("list-isc", "demo", "--all")) as {
      iscs: { id: string; shown: string }[];
    };

    expect(listed.iscs.map((isc) => [isc.id, isc.shown])).toEqual([
      ["k7m2p3xa", "k7m2"],
      ["r2d4k9pa", "r2d4k"],
      ["w90h", "w90h"],
      ["r2d4mm7c", "r2d4m"],
      ["w90hx3qa", "w90hx"],
    ]);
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
      progressNode: "none",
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

  test("starts with the node the ticket was filed on, and shows its title", async () => {
    seed();
    openNode("n1", "Filed here");
    const { id } = await projectCliJson("add-isc", "demo", "--title", "Short name", "x");
    const shown = await projectCliJson("show-isc", "demo", String(id));

    expect(Object.entries(shown)[0]).toEqual(["progressNode", "Filed here [n1]"]);
    expect(shown).toMatchObject({ title: "Short name", text: "x" });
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

  test("takes the start of an id, as long as only one ticket starts that way", async () => {
    seed("- [ ] ISC-w90h: old one\n- [ ] ISC-w90hx3qa: new one");

    expect(await projectCliJson("edit-isc", "demo", "w90hx", "renamed")).toMatchObject({
      id: "w90hx3qa",
      previous: "new one",
    });
    expect(await projectCliJson("edit-isc", "demo", "w90h", "kept")).toMatchObject({
      id: "w90h",
      previous: "old one",
    });
  });

  test("refuses a start two tickets share, and names both", async () => {
    seed("- [ ] ISC-r2d4k9pa: **First** a\n- [ ] ISC-r2d4mm7c: **Second** b");
    const run = await projectCli("edit-isc", "demo", "r2d4", "x");

    expect(run.code).toBe(1);
    expect(run.stderr).toContain("ISC-r2d4 is the start of 2 tickets");
    expect(run.stderr).toContain("ISC-r2d4k First");
    expect(run.stderr).toContain("ISC-r2d4m Second");
    expectUntouched("- [ ] ISC-r2d4k9pa: **First** a\n- [ ] ISC-r2d4mm7c: **Second** b");
  });

  test("keeps the ticket's title", async () => {
    seed("- [ ] ISC-ab12: **Named** old words");

    expect(await projectCliJson("edit-isc", "demo", "ab12", "new")).toMatchObject({
      previous: "old words",
      text: "new",
    });
    expect(stored().criteria).toBe("- [ ] ISC-ab12: **Named** new");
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
    [["add-isc", "demo", "--title", "New", "new one"]],
    [["edit-isc", "demo", "1", "reworded"]],
    [["complete-isc", "demo", "1"]],
    [["retire-isc", "demo", "1"]],
  ])("%p starts one", async (args) => {
    seed("- [ ] ISC-1: open");
    openNode();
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
      [
        "add-isc <name> <text...>",
        "Append a new open ISC to Criteria, or an idea with --idea",
      ],
      ["complete-isc <name> <id>", "Mark ISC-N as done"],
      ["reopen-isc <name> <id>", "Reopen ISC-N (mark not done)"],
      ["promote-isc <name> <id>", "Turn an idea into an open ISC, keeping its id"],
      [
        "list-isc <name>",
        "List open ISCs (default), or the closed, retired or idea ones",
      ],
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
      [
        "--all +Open, done, retired and ideas",
        "--closed +Done only",
        "--retired +Retired only",
        "--ideas +Ideas only",
      ],
    ],
    ["add-isc", ["--idea +Note it as an idea"]],
    ["retire-isc", ["--by <id> +The ISC that supersedes it"]],
  ])("%s documents its options", async (command, options) => {
    const { stdout } = await projectCli(command, "--help");

    for (const option of options) expect(stdout).toMatch(new RegExp(option));
  });
});
