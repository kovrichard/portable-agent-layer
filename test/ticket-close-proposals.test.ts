import { beforeEach, describe, expect, test } from "bun:test";
import { dirname, resolve } from "node:path";
import { closedTicketRefs } from "../src/progress/closing-refs";
import { appendEvent, readTree } from "../src/progress/progress-tree";
import {
  type GhRunner,
  PR_VIEW_FIELDS,
  settleAttachedPrs,
} from "../src/progress/progress-tree-prs";
import { renderSessionContext } from "../src/progress/progress-tree-render";
import {
  nodesWorkingOn,
  proposeTicketCloses,
  type TicketsOfProject,
  ticketsOfNode,
} from "../src/progress/ticket-close-proposals";
import { freshTestDir } from "./lib/test-home";

describe("the tickets a PR says it closes", () => {
  test.each([
    ["Closes ISC-2k9h.", ["2k9h"]],
    ["Fixes ISC-121 and ISC-134. **Merge #300 first.**", ["121", "134"]],
    ["fixed ISC-63, ISC-64 & ISC-65", ["63", "64", "65"]],
    ["Resolves: ISC-ab12", ["ab12"]],
    ["closes isc-AB12 and closes ISC-ab12", ["ab12"]],
  ])("%p names %p", (text, ids) => {
    expect(closedTicketRefs(text)).toEqual(ids);
  });

  test.each([
    "Refs ISC-142",
    "Phase 1 of ISC-69",
    "tracked as ISC-32",
    "out of scope here (ISC-46)",
    "this closes the gap ISC-6 left",
    "Closes #418",
  ])("%p names none", (text) => {
    expect(closedTicketRefs(text)).toEqual([]);
  });
});

let file: string;
let clock: number;

beforeEach(() => {
  file = resolve(freshTestDir(import.meta.file), "events.jsonl");
  clock = Date.parse("2026-11-28T08:00:00Z");
});

function at(): Date {
  clock += 1000;

  return new Date(clock);
}

const prUrl = (n: number) => `https://github.com/o/r/pull/${n}`;

function open(node: string, links?: { isc: string | number }) {
  appendEvent(
    "pal",
    node,
    "open",
    { title: `work ${node}`, parent: null, links },
    file,
    at()
  );
}

function attachTicket(node: string, ticket: string) {
  appendEvent("pal", node, "attach", { kind: "isc", ref: ticket }, file, at());
}

function merged(node: string, n: number, closes?: string[]) {
  appendEvent(
    "pal",
    node,
    "pr-settled",
    { ref: prUrl(n), state: "merged", at: "2026-11-29T09:00:00Z", closes },
    file,
    at()
  );
}

function finish(node: string) {
  appendEvent("pal", node, "done", {}, file, at());
}

const project: TicketsOfProject = {
  criteria: [
    "- [ ] ISC-ab12: sync after a ticket change",
    "- [ ] ISC-cd34: drop prune-isc",
    "- [ ] ISC-ef56: an old ticket once numbered 82",
  ].join("\n"),
  oldIscNumbers: { "82": ["ef56"], "6": ["ab12", "zz99"] },
};

const tree = () => readTree("pal", file);
const proposals = (of: TicketsOfProject = project) => proposeTicketCloses(tree(), of);
const proposedIds = () => proposals().map((p) => p.ticket);

describe("a node's tickets", () => {
  test("none when it was opened for none and has none attached", () => {
    open("a");

    expect(ticketsOfNode(tree().nodes.get("a") ?? fail())).toEqual([]);
  });

  test("the one it was opened for, then each attached, once", () => {
    open("a", { isc: 82 });
    attachTicket("a", "cd34");
    attachTicket("a", "82");

    expect(ticketsOfNode(tree().nodes.get("a") ?? fail())).toEqual(["82", "cd34"]);
  });
});

describe("the nodes that worked on a ticket", () => {
  test("found by its id, or by an old number that names it alone", () => {
    open("a", { isc: 82 });
    open("b");
    attachTicket("b", "ef56");
    open("c", { isc: 6 });
    open("d");
    finish("b");

    expect(nodesWorkingOn(tree(), "ef56", project.oldIscNumbers)).toEqual([
      { node: "a", title: "work a", status: "parked" },
      { node: "b", title: "work b", status: "done" },
    ]);
    expect(nodesWorkingOn(tree(), "ab12", project.oldIscNumbers)).toEqual([]);
    expect(nodesWorkingOn(tree(), "ef56").map((n) => n.node)).toEqual(["b"]);
  });
});

describe("a ticket looks done", () => {
  test("when a merged PR says it closes it, naming the PR", () => {
    open("a");
    merged("a", 422, ["ab12"]);

    expect(proposals()).toEqual([
      {
        ticket: "ab12",
        title: "sync after a ticket change",
        because: "PR #422 merged 2026-11-29 closes it",
      },
    ]);
  });

  test("by its old number, when that number names one ticket", () => {
    open("a");
    merged("a", 160, ["82"]);

    expect(proposedIds()).toEqual(["ef56"]);
  });

  test("when the node opened for it is finished", () => {
    open("a", { isc: "cd34" });
    finish("a");

    expect(proposals()).toEqual([
      {
        ticket: "cd34",
        title: "drop prune-isc",
        because: 'its node "work a" is finished',
      },
    ]);
  });

  test("when a finished node has it attached, each one", () => {
    open("a");
    attachTicket("a", "ab12");
    attachTicket("a", "cd34");
    finish("a");

    expect(proposedIds()).toEqual(["ab12", "cd34"]);
  });

  test("once, the finished node first, when a PR also closes it", () => {
    open("a", { isc: "ab12" });
    merged("a", 422, ["ab12"]);
    finish("a");

    expect(proposals().map((p) => p.because)).toEqual(['its node "work a" is finished']);
  });

  test("with a long title cut to 80 characters", () => {
    open("a");
    merged("a", 1, ["ab12"]);
    const long = { criteria: `- [ ] ISC-ab12: ${"x".repeat(100)}` };

    expect(proposals(long)[0]?.title).toBe(`${"x".repeat(79)}…`);
  });
});

describe("no ticket is proposed", () => {
  test("for an old number that named two tickets", () => {
    open("a");
    merged("a", 7, ["6"]);

    expect(proposals()).toEqual([]);
  });

  test("for a ticket the open set does not hold", () => {
    open("a");
    merged("a", 422, ["gh78", "nope"]);

    expect(proposals()).toEqual([]);
    expect(proposals({ criteria: project.criteria })).toEqual([]);
  });

  test("for a node still open, whatever it worked on", () => {
    open("a", { isc: "cd34" });
    attachTicket("a", "ab12");
    merged("a", 422);

    expect(proposals()).toEqual([]);
  });

  test("for a PR closed without merging", () => {
    open("a");
    appendEvent(
      "pal",
      "a",
      "pr-settled",
      { ref: "#9", state: "closed", at: "2026-11-29T09:00:00Z", closes: ["ab12"] },
      file,
      at()
    );

    expect(proposals()).toEqual([]);
  });
});

describe("settling a PR records the tickets it closes", () => {
  const MERGED = { state: "MERGED", mergedAt: "2026-11-29T09:00:00Z", closedAt: null };
  const CLOSED = { state: "CLOSED", mergedAt: null, closedAt: "2026-11-29T09:00:00Z" };

  function settleWith(replies: Record<string, object>) {
    const gh: GhRunner = (ref) => JSON.stringify(replies[ref] ?? null);
    settleAttachedPrs("pal", dirname(file), { file, gh, now: at() });
  }

  function attachPr(n: number) {
    appendEvent("pal", "a", "attach", { kind: "pr", ref: prUrl(n) }, file, at());
  }

  test("from a merged PR's title and body", () => {
    open("a");
    attachPr(422);
    settleWith({
      [prUrl(422)]: { ...MERGED, title: "x (closes ISC-ab12)", body: "Fixes ISC-cd34" },
    });

    expect(tree().nodes.get("a")?.settledPrs).toEqual([
      { ref: prUrl(422), state: "merged", at: MERGED.mergedAt, closes: ["ab12", "cd34"] },
    ]);
  });

  test("none from a PR that only refers to one, or one closed without merging", () => {
    open("a");
    attachPr(1);
    attachPr(2);
    settleWith({
      [prUrl(1)]: { ...MERGED, body: "Refs ISC-ab12" },
      [prUrl(2)]: { ...CLOSED, title: "t", body: "Closes ISC-ab12" },
    });

    expect(
      tree()
        .nodes.get("a")
        ?.settledPrs.map((pr) => [pr.state, pr.closes])
    ).toEqual([
      ["merged", []],
      ["closed", []],
    ]);
  });

  test("nothing for a PR said to be merged with no merge time", () => {
    open("a");
    attachPr(3);
    settleWith({ [prUrl(3)]: { ...MERGED, mergedAt: null, title: "Closes ISC-ab12" } });

    expect(tree().nodes.get("a")?.settledPrs).toEqual([]);
  });

  test("asks gh for the title and body", () => {
    expect(PR_VIEW_FIELDS.split(",")).toEqual(expect.arrayContaining(["title", "body"]));
  });
});

describe("the session context", () => {
  const ticketRows = (text: string) =>
    text.split("\n").filter((line) => line.startsWith("- ISC-"));

  test("lists each proposal with the command that closes it", () => {
    open("a");
    merged("a", 422, ["ab12"]);

    expect(renderSessionContext(tree(), new Date(), proposals())).toContain(
      "Tickets done? (a merged PR closes them, or their node finished):\n- ISC-ab12 sync after a ticket change — PR #422 merged 2026-11-29 closes it; close with pal cli project complete-isc pal ab12"
    );
  });

  test("lists at most five", () => {
    open("a");
    const many = Array.from({ length: 7 }, (_, i) => ({
      ticket: `t${i}`,
      title: "x",
      because: "y",
    }));

    expect(ticketRows(renderSessionContext(tree(), new Date(), many))).toHaveLength(5);
  });

  test("has no ticket section when nothing is proposed, or nothing is passed", () => {
    open("a");

    expect(renderSessionContext(tree(), new Date(), [])).not.toContain("Tickets done?");
    expect(renderSessionContext(tree())).not.toContain("Tickets done?");
  });
});

function fail(): never {
  throw new Error("node missing");
}
