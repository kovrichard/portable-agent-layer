import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  readTicketSections,
  type SharedTickets,
  serializeTicket,
  type TicketState,
  ticketLogIn,
  writeTicketSections,
} from "../src/progress/tickets";
import { freshTestDir } from "./lib/test-home";

const NOON = new Date("2026-12-18T12:00:00.000Z");
const none = { criteria: "", changelog: "" };

const opened = (ticket: string, text: string, at: string): TicketState => ({
  at,
  ticket,
  status: "open",
  text,
  since: at,
});

const theirs = opened("q7w2abcd", "fix the deploy", "2026-12-18T09:00:00.000Z");
const mine = opened("k9x4abcd", "write the docs", "2026-12-18T08:00:00.000Z");

function owner(shared: SharedTickets) {
  return { name: "demo", created: "2026-12-01T00:00:00.000Z", shared };
}

const teammateOpened = (
  ...states: { state: TicketState; by: string }[]
): SharedTickets => ({
  states,
  openedBy: new Map([[theirs.ticket, "Nora"]]),
});

function projectWith(...own: TicketState[]): string {
  const dir = freshTestDir(import.meta.file);
  writeFileSync(ticketLogIn(dir), own.map((s) => `${serializeTicket(s)}\n`).join(""));

  return dir;
}

const logLines = (dir: string) =>
  existsSync(ticketLogIn(dir))
    ? readFileSync(ticketLogIn(dir), "utf-8").trim().split("\n")
    : [];

describe("teammates' tickets", () => {
  test("show beside your own, with who opened them", () => {
    const dir = projectWith(mine);
    const read = readTicketSections(
      dir,
      owner(teammateOpened({ state: theirs, by: "Nora" })),
      none
    );

    expect(read.sections.criteria).toBe(
      [
        "- [ ] ISC-k9x4abcd: write the docs",
        "- [ ] ISC-q7w2abcd: fix the deploy · by Nora",
      ].join("\n")
    );
  });

  test("a save that leaves them alone writes nothing for them", () => {
    const dir = projectWith(mine);
    const shared = owner(teammateOpened({ state: theirs, by: "Nora" }));
    const read = readTicketSections(dir, shared, none).sections;
    const before = logLines(dir);
    writeTicketSections(
      dir,
      shared,
      { ...read, criteria: `${read.criteria}\n- [ ] ISC-n3wtabcd: new one` },
      () => none,
      NOON
    );

    expect(logLines(dir)).toEqual([
      ...before,
      serializeTicket(opened("n3wtabcd", "new one", NOON.toISOString())),
    ]);
  });

  test("closing one writes one line of yours, without the by-line, and shows who closed it", () => {
    const dir = projectWith(mine);
    const shared = owner(teammateOpened({ state: theirs, by: "Nora" }));
    const read = readTicketSections(dir, shared, none).sections;
    writeTicketSections(
      dir,
      shared,
      {
        criteria: "- [ ] ISC-k9x4abcd: write the docs",
        changelog: `${read.changelog}\n### Archived 2026-12-18\n- [x] ISC-q7w2abcd: fix the deploy · by Nora`,
      },
      () => none,
      NOON
    );
    const closed = {
      ...theirs,
      at: NOON.toISOString(),
      status: "done" as const,
      since: NOON.toISOString(),
    };

    expect(logLines(dir).at(-1)).toBe(serializeTicket({ ...closed, title: undefined }));
  });

  test("one of yours a teammate closed says who closed it", () => {
    const dir = projectWith(mine);
    const closedByNora = {
      ...mine,
      at: "2026-12-18T10:00:00.000Z",
      status: "done" as const,
      since: "2026-12-18T10:00:00.000Z",
    };
    const shared = owner({
      states: [{ state: closedByNora, by: "Nora" }],
      openedBy: new Map(),
    });

    expect(readTicketSections(dir, shared, none).sections.changelog).toBe(
      "### Archived 2026-12-18\n- [x] ISC-k9x4abcd: write the docs · closed by Nora"
    );
  });

  test("an old ISA.md that holds one of theirs imports it as nobody's", () => {
    const dir = projectWith(mine);
    const shared = owner(teammateOpened({ state: theirs, by: "Nora" }));
    const stored = {
      criteria: "- [ ] ISC-q7w2abcd: fix the deploy · by Nora",
      changelog: "",
    };
    const read = readTicketSections(dir, shared, stored).sections;
    writeTicketSections(dir, shared, read, () => stored, NOON);

    expect(logLines(dir)).toEqual([serializeTicket(mine)]);
  });
});
