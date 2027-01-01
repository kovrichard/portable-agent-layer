import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { runProgress } from "../src/cli/progress";
import { readEvents } from "../src/progress/progress-tree";
import {
  renderPromptLine,
  renderSessionContext,
  renderTreeList,
} from "../src/progress/progress-tree-render";
import {
  mergedButOpen,
  recentlyFinished,
  similarNodes,
} from "../src/progress/progress-tree-tidy";
import { proposeTicketCloses } from "../src/progress/ticket-close-proposals";
import { openWork } from "../src/tools/control-room/work";
import {
  closeOn,
  leftAloneLongEnough,
  on,
  open,
  record,
  SCOPE,
  statusOf,
  treeOf,
} from "./lib/stale-fixture";
import { freshTestDir } from "./lib/test-home";

let printed: string[];
let logSpy: ReturnType<typeof spyOn> | undefined;
let errSpy: ReturnType<typeof spyOn> | undefined;

beforeEach(() => {
  logSpy?.mockRestore();
  errSpy?.mockRestore();
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  printed = [];
  logSpy = spyOn(console, "log").mockImplementation((...a) => printed.push(a.join(" ")));
  errSpy = spyOn(console, "error").mockImplementation((...a) =>
    printed.push(a.join(" "))
  );
});

const later = on(5, 20);

async function progress(...args: string[]): Promise<string> {
  printed = [];
  await runProgress([...args, "--scope", SCOPE]);

  return printed.join("\n");
}

/** Item x is closed as stale on day 5, with whatever a test recorded on it on day 0. */
function closedX(recordMore: () => void = () => undefined): void {
  leftAloneLongEnough();
  recordMore();
  closeOn(5);
  expect(statusOf("x")).toBe("stale");
}

describe("an item closed as stale leaves", () => {
  const settled = () => {
    record(on(0), "x", "attach", { kind: "pr", ref: "#7" });
    record(on(0), "x", "pr-settled", {
      ref: "#7",
      state: "merged",
      at: on(0, 11).toISOString(),
    });
  };

  test("the session text, with its follow-ups", () => {
    closedX(() => record(on(0), "x", "follow-up", { text: "ask the vendor" }));
    const text = renderSessionContext(treeOf(), later);

    expect(text).not.toContain("Item x");
    expect(text).not.toContain("ask the vendor");
  });

  test("the count of parked items in every prompt", () => {
    leftAloneLongEnough();
    const parked = () => renderPromptLine(treeOf(), false, later);
    expect(parked()).toContain("· 2 parked");
    closeOn(5);
    expect(parked()).toContain("· 1 parked");
  });

  test("the suggestion to finish what merged", () => {
    leftAloneLongEnough();
    settled();
    expect(mergedButOpen(treeOf()).map(({ node }) => node.id)).toEqual(["x"]);
    closeOn(5);
    expect(mergedButOpen(treeOf())).toEqual([]);
  });

  test("the control room's open work", () => {
    const cards = () => openWork(later).map((card) => card.node);
    leftAloneLongEnough();
    expect(cards()).toContain("x");
    closeOn(5);
    expect(cards()).not.toContain("x");
  });
});

describe("closed as stale is not finished", () => {
  test("it is not among what was finished lately", () => {
    closedX();
    expect(recentlyFinished(treeOf(), later)).toEqual([]);
  });

  test("its tickets are not proposed for closing, and stay attached", () => {
    const tickets = { criteria: "- [ ] ISC-ab12: **Import** the archive" };
    closedX(() => record(on(0), "x", "attach", { kind: "isc", ref: "ab12" }));

    expect(proposeTicketCloses(treeOf(), tickets)).toEqual([]);
    expect(
      treeOf()
        .nodes.get("x")
        ?.artifacts.map((a) => a.ref)
    ).toEqual(["ab12"]);

    record(on(6), "x", "done", {});
    expect(proposeTicketCloses(treeOf(), tickets).map((p) => p.ticket)).toEqual(["ab12"]);
  });
});

describe("pal cli progress list", () => {
  test("says how many it leaves out, and --stale includes them", async () => {
    closedX();
    const short = await progress("list");
    expect(short).not.toContain("Item x");
    expect(short).toContain("1 item closed as stale: pal cli progress list --stale");

    const full = await progress("list", "--stale");
    expect(full).toContain("~ Item x [x]");
    expect(full).not.toContain("closed as stale:");
  });

  test("--all still means finished nodes alone", async () => {
    closedX();
    expect(await progress("list", "--all")).not.toContain("~ Item x [x]");
  });

  test("shows what sits under an item it leaves out in that item's place", () => {
    open(on(0), "parent");
    open(on(0), "child", "parent");
    record(on(0), "parent", "done", {});

    expect(renderTreeList(treeOf(), {}, later).split("\n")).toEqual([
      "◆ pal",
      "  ‖ Item child [child] (idle since 2026-10-01) — no stopped-at recorded",
    ]);
  });
});

describe("pal cli progress stale", () => {
  test("names the limit, the numbers behind it in one sentence, and what was closed", async () => {
    closedX(() => record(on(0), "x", "stopped", { text: "half way" }));
    const text = await progress("stale");

    expect(text).toContain(
      "PAL closes an item as stale after 5 days on which its project"
    );
    expect(text).toContain(
      "Why 5: of the 41 times an item was left alone for 5 or more such days, someone came back 0 times, which puts the chance of a return at 2.3%, and this is the first wait that brings it below 5%."
    );
    expect(text).toContain("Closed as stale in pal: 1");
    expect(text).toContain(
      "- Item x [x] (closed 2026-10-06, last worked on 2026-10-01) — stopped at: half way"
    );
    expect(text).toContain("pal cli progress enter <id> --scope pal");
  });

  test("says it waits its longest while there is too little history", async () => {
    open(on(0), "x");
    const text = await progress("stale");

    expect(text).toContain("after 60 days");
    expect(text).toContain(
      "Why 60: it is the longest PAL waits, because after no shorter wait the chance of a return was below 5% so far (items left alone for 60 or more such days: 0, returned to: 0)."
    );
    expect(text).toContain("Nothing is closed as stale in pal.");
  });

  test("counts the other projects, and --all lists them", async () => {
    closedX();
    expect(await progress("stale")).toContain(
      "40 more items in other projects: pal cli progress stale --all"
    );
    expect(await progress("stale", "--all")).toContain("Closed as stale in habits: 40");
  });

  test("counts each item's follow-ups, which are out of sight with it", async () => {
    closedX(() => {
      record(on(0), "x", "follow-up", { text: "ask the vendor" });
      record(on(0), "x", "follow-up", { text: "tell the client" });
    });

    expect(await progress("stale")).toContain(
      "- Item x [x] (closed 2026-10-06, last worked on 2026-10-01, 2 follow-ups)"
    );
  });

  test("closes nothing and writes nothing by being looked at", async () => {
    leftAloneLongEnough();
    const before = readEvents().length;
    const text = await progress("stale");

    expect(text).toContain("Nothing is closed as stale in pal.");
    expect(statusOf("x")).toBe("open");
    expect(readEvents()).toHaveLength(before);
  });

  test("--preview names what the next pass would close, and closes nothing", async () => {
    leftAloneLongEnough();
    record(on(0), "x", "follow-up", { text: "ask the vendor" });
    const before = readEvents().length;
    const text = await progress("stale", "--preview");

    expect(text).toContain("The next pass would close in pal: 1");
    expect(text).toContain("- Item x [x] (last worked on 2026-10-01, 1 follow-up)");
    expect(text).toContain(
      "40 more items in other projects: pal cli progress stale --preview --all"
    );
    expect(await progress("stale", "--preview", "--all")).toContain(
      "The next pass would close in habits: 40"
    );
    expect(statusOf("x")).toBe("open");
    expect(readEvents()).toHaveLength(before);
  });

  test("--preview says so when there is nothing to close, and --json lists the items", async () => {
    closedX();
    expect(await progress("stale", "--preview")).toContain(
      "The next pass would close nothing in pal."
    );
    record(on(0), "late", "open", { title: "Item late", parent: null });
    const { wouldClose } = JSON.parse(await progress("stale", "--preview", "--json"));
    expect(wouldClose.map((item: { id: string }) => item.id)).toEqual(["late"]);
  });

  test("takes one of --close, --preview and --undo at a time", async () => {
    closedX();
    expect(await progress("stale", "--undo", "--preview")).toContain(
      "one of --close, --preview and --undo"
    );
    expect(statusOf("x")).toBe("stale");
  });

  test("--close closes now what has gone stale", async () => {
    leftAloneLongEnough();
    expect(await progress("stale", "--close")).toContain("Closed 41 items as stale now.");
    expect(statusOf("x")).toBe("stale");
  });

  test("--json gives the limit and the items", async () => {
    closedX();
    const { limit, closed } = JSON.parse(await progress("stale", "--json"));

    expect(limit).toMatchObject({ days: 5, leftAlone: 41, returned: 0 });
    expect(closed).toEqual([
      {
        scope: SCOPE,
        id: "x",
        title: "Item x",
        closedAsStale: on(5, 14).toISOString(),
        lastWorkedOn: on(0).toISOString(),
        stoppedAt: null,
        followUps: 0,
      },
    ]);
  });
});

describe("finding and bringing back", () => {
  test("one command brings an item back", async () => {
    closedX();
    expect(await progress("enter", "x")).toContain("Entered Item x [x]");
    expect(statusOf("x")).toBe("open");
  });

  test("its detail says it is closed as stale, and since when", async () => {
    closedX();
    expect(await progress("show", "--node", "x")).toContain(
      "Item x [x] — closed as stale on 2026-10-06"
    );
  });

  test("opening the same topic names it, however long ago it was closed", async () => {
    leftAloneLongEnough();
    record(on(0), "y", "open", { title: "Vendor invoice import", parent: null });
    closeOn(5);
    expect(similarNodes(treeOf(), "Invoice import", on(300)).map((n) => n.id)).toEqual([
      "y",
    ]);

    expect(await progress("open", "Invoice import")).toContain(
      "- Vendor invoice import [y] (closed as stale) · pal cli progress enter y"
    );
  });
});
