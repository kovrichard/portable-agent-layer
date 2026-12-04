import { describe, expect, test } from "bun:test";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { v21TicketsIntoBronze } from "../src/cli/migrations/v21-tickets-into-bronze";
import { appendEvent } from "../src/progress/progress-tree";
import { readProject } from "../src/progress/projects";
import { recordTicketLine, ticketEventId } from "../src/progress/ticket-events";
import {
  adoptTicketLog,
  checkTicketLog,
  rebuildTicketLog,
  ticketLinesInBronze,
} from "../src/progress/ticket-replay";
import {
  projectCli,
  projectCliHome,
  projectCliJson,
  seedProject,
} from "./lib/project-cli-fixture";
import { removeOnceReleased } from "./lib/remove-once-released";

const home = projectCliHome(import.meta.file);
const logFile = () => resolve(home(), "work", "projects", "demo", "tickets.jsonl");
const logLines = () => readFileSync(logFile(), "utf-8").split("\n").filter(Boolean);
const sorted = (lines: string[]) => [...lines].sort();

function bronzeLines(store: "events" | "event-text"): Record<string, unknown>[] {
  const file = resolve(
    storeLocation(store),
    `${new Date().toISOString().slice(0, 7)}.jsonl`
  );
  if (!existsSync(file)) return [];

  return readFileSync(file, "utf-8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((record) => record.type === "ticket");
}

async function workedOnTickets(): Promise<void> {
  seedProject(home(), { criteria: "- [ ] ISC-ab12: first" });
  appendEvent("demo", "n1", "open", { title: "Ticket work", parent: null });
  await projectCliJson("add-isc", "demo", "--title", "Second", "second");
  await projectCliJson("edit-isc", "demo", "ab12", "first, reworded");
  await projectCliJson("complete-isc", "demo", "ab12");
}

/** A line written by a PAL that did not record tickets yet, or synced in from one. */
function lineWithNoEvent(): string {
  const line = JSON.stringify({
    at: "2026-11-01T10:00:00.000Z",
    ticket: "zz99",
    status: "open",
    text: "from an older machine",
    since: "2026-11-01T10:00:00.000Z",
  });
  appendFileSync(logFile(), `${line}\n`);

  return line;
}

describe("a ticket change", () => {
  test("is a ticket event in bronze, its text in the event-text store", async () => {
    seedProject(home(), { criteria: "- [ ] ISC-ab12: first" });
    const [line] = logLines();

    expect(bronzeLines("events")).toEqual([
      expect.objectContaining({
        id: ticketEventId("demo", line as string),
        type: "ticket",
        iscProject: "demo",
        ticket: "ab12",
        status: "open",
      }),
    ]);
    expect(bronzeLines("events")[0]).not.toHaveProperty("text");
    expect(bronzeLines("event-text")).toEqual([
      expect.objectContaining({
        id: ticketEventId("demo", line as string),
        text: "first",
      }),
    ]);
  });

  test("leaves a line that is not JSON out of bronze", () => {
    recordTicketLine("demo", "not a ticket state");

    expect(bronzeLines("events")).toEqual([]);
  });

  test("gets the same event id for the same line, wherever it is recorded", () => {
    expect(ticketEventId("demo", "x")).toBe(ticketEventId("demo", "x"));
    expect(ticketEventId("demo", "x")).not.toBe(ticketEventId("other", "x"));
    expect(ticketEventId("demo", "x")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );
  });
});

describe("the ticket log rebuilt from bronze", () => {
  test("holds every line the log held, after the log is deleted", async () => {
    await workedOnTickets();
    const before = logLines();
    const tickets = readProject("demo")?.criteria;
    removeOnceReleased(logFile());

    expect(await rebuildTicketLog("demo")).toBe(before.length);
    expect(sorted(logLines())).toEqual(sorted(before));
    expect(readProject("demo")?.criteria).toBe(tickets);
  });

  test("is refused while the log holds a line bronze lacks, until it is adopted", async () => {
    await workedOnTickets();
    const old = lineWithNoEvent();

    expect(await checkTicketLog("demo")).toEqual({
      missingInBronze: [old],
      missingInLog: [],
    });
    expect(rebuildTicketLog("demo")).rejects.toThrow(
      "1 line(s) of demo's ticket log are not in bronze; run pal cli project ticket-log adopt demo first"
    );
    expect(adoptTicketLog("demo")).toBe(1);
    expect(adoptTicketLog("demo")).toBe(0);
    expect(await checkTicketLog("demo")).toEqual({
      missingInBronze: [],
      missingInLog: [],
    });
    expect(await ticketLinesInBronze("demo")).toContain(old);
  });

  test("leaves out another project's tickets", async () => {
    await workedOnTickets();
    seedProject(home(), { name: "other", criteria: "- [ ] ISC-cd34: theirs" });

    expect((await ticketLinesInBronze("demo")).join("\n")).not.toContain("theirs");
  });
});

describe("pal cli project ticket-log", () => {
  test("check says whether the log and bronze agree", async () => {
    await workedOnTickets();

    expect(await projectCliJson("ticket-log", "check", "demo")).toEqual({
      name: "demo",
      inStep: true,
      missingInBronze: 0,
      missingInLog: 0,
    });
    lineWithNoEvent();
    expect(await projectCliJson("ticket-log", "check", "demo")).toMatchObject({
      inStep: false,
      missingInBronze: 1,
    });
  });

  test("rebuild exits 1 rather than lose a line, and adopt then lets it run", async () => {
    await workedOnTickets();
    lineWithNoEvent();
    const refused = await projectCli("ticket-log", "rebuild", "demo");

    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain("run pal cli project ticket-log adopt demo first");
    expect(await projectCliJson("ticket-log", "adopt", "demo")).toEqual({
      name: "demo",
      recorded: 1,
    });
    expect(await projectCliJson("ticket-log", "rebuild", "demo")).toEqual({
      name: "demo",
      rebuilt: 5,
    });
  });

  test("names a project that does not exist", async () => {
    expect((await projectCli("ticket-log", "check", "nope")).code).toBe(1);
  });
});

describe("migration v21", () => {
  test("records the lines written before tickets reached bronze", async () => {
    await workedOnTickets();
    lineWithNoEvent();

    expect(v21TicketsIntoBronze.check()).toEqual({
      pending: true,
      detail: "1 ticket line(s) in 1 project(s) with no event",
    });
    expect(v21TicketsIntoBronze.run(true).results).toEqual([
      "demo: would record 1 ticket line(s)",
    ]);
    expect(v21TicketsIntoBronze.check().pending).toBe(true);
    expect(v21TicketsIntoBronze.run().results).toEqual([
      "demo: recorded 1 ticket line(s)",
    ]);
    expect(v21TicketsIntoBronze.check()).toEqual({ pending: false, detail: undefined });
  });

  test("waits until the stores moved into records/, and starts no folder there", () => {
    expect(v21TicketsIntoBronze.check()).toEqual({ pending: false, detail: undefined });
    expect(v21TicketsIntoBronze.run().migrated).toBe(0);
    expect(existsSync(resolve(home(), "records"))).toBe(false);
  });
});
