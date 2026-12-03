import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { appendFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { appendEvent, type LoggedEvent } from "../src/bronze/events";
import { wrappedCommand } from "../src/cli/wrapped";
import { reload } from "../src/core/settings";
import { runCommand } from "../src/tools/lib/command";
import { totalsLines } from "../src/tools/lib/wrapped/render";
import { type WrappedTotals, wrappedTotals } from "../src/tools/lib/wrapped/totals";
import { yearOf } from "../src/tools/lib/wrapped/year";
import { budapestHome, event, hoursIn } from "./lib/wrapped-events";

let home: string;

const totalsOf = (events: LoggedEvent[]) => wrappedTotals(events, hoursIn(events));

beforeEach(() => {
  home = budapestHome(import.meta.file);
});

function inTimezone(timezone: string) {
  writeFileSync(
    resolve(home, "memory", "pal-settings.json"),
    JSON.stringify({ identity: { principal: { timezone } } })
  );
  reload();
}

describe("the year's events", () => {
  test("a year starts and ends at midnight in the principal's timezone", () => {
    appendEvent(
      "commit",
      {},
      { ts: "2025-12-31T23:30:00.000Z", id: "new-year-in-budapest" }
    );
    appendEvent("commit", {}, { ts: "2025-12-31T22:30:00.000Z", id: "still-last-year" });
    appendEvent(
      "commit",
      {},
      { ts: "2026-12-31T23:30:00.000Z", id: "already-next-year" }
    );
    appendEvent("commit", {}, { ts: "2026-12-31T22:30:00.000Z", id: "last-hour" });

    expect(yearOf(2026).events.map((e) => e.id)).toEqual([
      "new-year-in-budapest",
      "last-hour",
    ]);
  });

  test("the year's model calls and turns end at the same local midnight", () => {
    const call = (ts: string) =>
      appendEvent("model_call", { model: "m", inputTokens: 1 }, { ts, session: "s" });
    call("2025-12-31T22:30:00.000Z");
    call("2025-12-31T23:30:00.000Z");
    appendEvent("turn", {}, { ts: "2025-12-31T22:59:00.000Z", session: "s" });
    appendEvent("turn", {}, { ts: "2025-12-31T23:10:00.000Z", session: "s", id: "new" });

    const year = yearOf(2026);
    expect(year.hours.map((h) => h.hour)).toEqual(["2025-12-31T23"]);
    expect(year.turns.map((t) => t.id)).toEqual(["new"]);
  });

  test("the year's edges hold in the timezones furthest from UTC", () => {
    appendEvent("commit", {}, { ts: "2026-12-31T10:30:00.000Z", id: "kiritimati-2027" });
    appendEvent("commit", {}, { ts: "2026-12-31T09:30:00.000Z", id: "kiritimati-2026" });
    appendEvent("commit", {}, { ts: "2026-01-01T11:30:00.000Z", id: "baker-2025" });
    appendEvent("commit", {}, { ts: "2026-01-01T12:30:00.000Z", id: "baker-2026" });

    inTimezone("Pacific/Kiritimati");
    expect(yearOf(2026).events.map((e) => e.id)).toEqual([
      "baker-2025",
      "baker-2026",
      "kiritimati-2026",
    ]);

    inTimezone("Etc/GMT+12");
    expect(yearOf(2026).events.map((e) => e.id)).toEqual([
      "baker-2026",
      "kiritimati-2027",
      "kiritimati-2026",
    ]);
  });
});

describe("totals", () => {
  test("projects and commits are counted, events without a project are not one", () => {
    const totals = totalsOf([
      event("commit", {}, { project: "a" }),
      event("commit", {}, { project: "b" }),
      event("turn", {}, { project: "a" }),
      event("turn"),
    ]);
    expect(totals.projects).toBe(2);
    expect(totals.commits).toBe(2);
  });

  describe("sessions", () => {
    const spawned = { entrypoint: "sdk-cli" };
    const sessions = (...events: LoggedEvent[]) => totalsOf(events).sessions;

    test("one PAL spawned for its own inference is not the user's, even when it ends", () => {
      expect(
        sessions(
          event("model_call", spawned, { session: "pal-haiku" }),
          event("session_end", {}, { session: "pal-haiku" })
        )
      ).toBe(0);
    });

    test("an SDK session the user typed into is theirs", () => {
      expect(
        sessions(
          event("model_call", spawned, { session: "discord" }),
          event("turn", {}, { session: "discord" })
        )
      ).toBe(1);
    });

    test("a terminal session that also spawned is the user's", () => {
      expect(
        sessions(
          event("model_call", { entrypoint: "cli" }, { session: "terminal" }),
          event("model_call", spawned, { session: "terminal" })
        )
      ).toBe(1);
    });

    test("only a model call marks a spawn", () => {
      expect(sessions(event("session_start", spawned, { session: "started" }))).toBe(1);
    });

    test("events outside any session are not one", () => {
      expect(sessions(event("commit"))).toBe(0);
    });
  });

  test("tokens add every counted field; a call with no counts is reported, not zero", () => {
    const totals = totalsOf([
      event("model_call", {
        inputTokens: 10,
        outputTokens: 5,
        cacheWrite5m: 100,
        cacheWrite1h: 1000,
        cacheRead: 10000,
        thinkingTokens: 3,
      }),
      event("model_call", { outputTokens: 7 }),
      event("model_call"),
    ]);
    expect(totals.tokens).toBe(11122);
    expect(totals.callsWithoutTokens).toBe(1);
  });

  test("API-equivalent and paid come from the cost report's pricing", () => {
    const totals = totalsOf([
      event("model_call", { costUsd: 0.25, billing: "api" }, { runtime: "opencode" }),
      event(
        "model_call",
        { costUsd: 0.5, billing: "api" },
        { runtime: "opencode", ts: "2026-07-01T10:00:00.000Z" }
      ),
      event("model_call", {}, { runtime: "copilot", billing: "api" }),
    ]);
    expect(totals.cost).toEqual({ apiEquivalent: 0.75, unpriced: 1, paid: 0.75 });
  });

  test("paid stays unknown when one agent's billing is", () => {
    const totals = totalsOf([
      event("model_call", { costUsd: 0.25, billing: "api" }, { runtime: "opencode" }),
      event("model_call", {}, { runtime: "copilot" }),
    ]);
    expect(totals.cost.paid).toBeNull();
  });
});

describe("the totals as printed", () => {
  const totals = (overrides: Partial<WrappedTotals>): WrappedTotals => ({
    projects: 1200,
    sessions: 3,
    commits: 4,
    tokens: 1234567,
    callsWithoutTokens: 0,
    cost: { apiEquivalent: 12.5, unpriced: 0, paid: 100 },
    ...overrides,
  });

  test("every count is labelled and known amounts print plainly", () => {
    expect(totalsLines(totals({}))).toEqual([
      "\n  Totals\n",
      "    projects             1,200",
      "    sessions             3",
      "    commits              4",
      "    tokens               1,234,567",
      "    API-equivalent       $12.50",
      "    paid                 $100.00",
    ]);
  });

  test("what is not known is said, not printed as zero", () => {
    const lines = totalsLines(
      totals({
        callsWithoutTokens: 2,
        cost: { apiEquivalent: 12.5, unpriced: 3, paid: null },
      })
    );
    expect(lines.slice(4)).toEqual([
      "    tokens               1,234,567 + 2 calls without counts",
      "    API-equivalent       $12.50 + 3 unpriced calls",
      "    paid                 unknown",
    ]);
  });
});

async function wrapped(
  ...args: string[]
): Promise<{ code: number; text: string; errors: string }> {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const joined = (calls: unknown[][]) => calls.map((c) => c.join(" ")).join("\n");

  try {
    const code = await runCommand(wrappedCommand, args, ["pal", "cli", "wrapped"]);

    return { code, text: joined(log.mock.calls), errors: joined(error.mock.calls) };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

describe("pal cli wrapped", () => {
  test("prints the asked year's totals", async () => {
    appendEvent("commit", {}, { ts: "2025-05-01T10:00:00.000Z" });
    appendEvent("commit", {}, { ts: "2025-05-02T10:00:00.000Z" });
    appendEvent("commit", {}, { ts: "2026-05-01T10:00:00.000Z" });

    const { code, text } = await wrapped("--year", "2025");
    expect(code).toBe(0);
    expect(text).toContain("PAL Wrapped 2025");
    expect(text).toMatch(/commits +2\n/);
  });

  test("a year with nothing logged says so", async () => {
    const { code, text } = await wrapped("--year", "2019");
    expect(code).toBe(0);
    expect(text).toContain("No events logged in 2019");
  });

  test("without --year it is this year", async () => {
    const { text } = await wrapped();
    expect(text).toContain(`PAL Wrapped ${new Date().getFullYear()}`);
  });

  describe("on two machines", () => {
    const ts = "2025-05-03T10:00:00.000Z";

    beforeEach(() => {
      appendEvent("turn", { words: 3 }, { ts, session: "here-1" });
      appendEvent("commit", {}, { ts, id: "c1" });
      const desk = [
        event(
          "machine_named",
          { machineId: "m-desk", label: "desk", os: "linux" },
          { ts }
        ),
        event("turn", { words: 3 }, { ts, session: "desk-1" }),
        event("turn", { words: 3 }, { ts, session: "desk-2" }),
      ].map((e) => `${JSON.stringify({ ...e, machine: "m-desk" })}\n`);
      const idle = `${JSON.stringify({ ...event("repo_state", {}, { ts }), machine: "unknown" })}\n`;
      appendFileSync(
        resolve(storeLocation("events"), "2025-05.jsonl"),
        desk.join("") + idle
      );
    });

    test("--machine tells one machine's year, every commit still counted", async () => {
      const { code, text } = await wrapped("--year", "2025", "--machine", "desk");
      expect(code).toBe(0);
      expect(text).toContain("PAL Wrapped 2025 · desk");
      expect(text).toMatch(/sessions +2\n/);
      expect(text).toMatch(/commits +1\n/);
      expect(text).not.toContain("Machines");
    });

    test("without it, a section splits the sessions by machine", async () => {
      const { text } = await wrapped("--year", "2025");
      expect(text).toMatch(/sessions +3\n/);
      expect(text).toMatch(/Machines\n\n {4}desk +2 sessions/);
      expect(text).not.toMatch(/Machines[\s\S]*0 sessions/);
    });

    test("a machine silver does not know is refused, naming the known ones", async () => {
      const { code, errors } = await wrapped("--machine", "nope");
      expect(code).not.toBe(0);
      expect(errors).toContain("no machine is named nope (known: desk");
    });
  });

  test.each(["26", "2026x", "x2026"])(
    "--year %s is refused and says why",
    async (year) => {
      const { code, errors } = await wrapped("--year", year);
      expect(code).not.toBe(0);
      expect(errors).toContain(`--year takes a year, got: ${year}`);
    }
  );
});
