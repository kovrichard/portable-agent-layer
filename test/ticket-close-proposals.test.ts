import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { closedTicketRefs } from "../src/progress/closing-refs";
import { appendEvent, readTree } from "../src/progress/progress-tree";
import { renderSessionContext } from "../src/progress/progress-tree-render";
import {
  proposeTicketCloses,
  type TicketsOfProject,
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

function merged(node: string, n: number, closes?: string[]) {
  appendEvent(
    "pal",
    node,
    "pr-settled",
    { ref: `#${n}`, state: "merged", at: "2026-11-29T09:00:00Z", closes },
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
  changelog: "### Archived 2026-11-01\n- [x] ISC-gh78: already closed",
  oldIscNumbers: { "82": ["ef56"], "6": ["ab12", "zz99"] },
};

const proposals = () => proposeTicketCloses(readTree("pal", file), project);
const proposedIds = () => proposals().map((p) => p.ticket);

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

  test("when the node linked to it is finished", () => {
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

  test("once, when a PR and a finished node both point at it", () => {
    open("a", { isc: "ab12" });
    merged("a", 422, ["ab12"]);
    finish("a");

    expect(proposedIds()).toEqual(["ab12"]);
  });
});

describe("no ticket is proposed", () => {
  test("for an old number that named two tickets", () => {
    open("a");
    merged("a", 7, ["6"]);

    expect(proposals()).toEqual([]);
  });

  test("for a ticket already closed, or one the project does not have", () => {
    open("a");
    merged("a", 422, ["gh78", "nope"]);

    expect(proposals()).toEqual([]);
  });

  test("for a linked node still open", () => {
    open("a", { isc: "cd34" });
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

describe("the session context", () => {
  test("lists each proposal with the command that closes it", () => {
    open("a");
    merged("a", 422, ["ab12"]);

    expect(
      renderSessionContext(readTree("pal", file), new Date(), proposals())
    ).toContain(
      "Tickets done? (a merged PR closes them, or their node finished):\n- ISC-ab12 sync after a ticket change — PR #422 merged 2026-11-29 closes it; close with pal cli project complete-isc pal ab12"
    );
  });

  test("has no ticket section when nothing is proposed", () => {
    open("a");

    expect(renderSessionContext(readTree("pal", file), new Date(), [])).not.toContain(
      "Tickets done?"
    );
  });
});
