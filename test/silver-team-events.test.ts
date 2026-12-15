import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { reload } from "../src/core/settings";
import { readSilver, verifySilver } from "../src/silver/silver";
import { teamEventRows, teamEventsTable } from "../src/silver/team-events";
import { retractTeamEvent } from "../src/team/retract";
import { statusLines, teamStatus } from "../src/team/status";
import { appendLines, appendTeamEvent, streamFile } from "../src/team/team-bronze";
import { freshTestDir } from "./lib/test-home";

let home: string;
const alex = { team: "t1", member: "alex" };

beforeEach(() => {
  home = resolve(freshTestDir(import.meta.file), "home");
  process.env.PAL_HOME = home;
  reload();
});

describe("team silver", () => {
  test("holds each team's events from every writer stream, oldest first, slimmed", () => {
    const first = appendTeamEvent(home, alex, "decision", { why: "x" }, { text: "long" });
    const other = appendTeamEvent(home, { team: "t2", member: "alex" }, "ticket", {});
    appendLines(streamFile(home, "t1", "nora", "s2"), [
      JSON.stringify({
        id: "n1",
        ts: "2030-01-01T00:00:00.000Z",
        type: "project",
        member: "nora",
        stream: "s2",
        fields: {},
      }),
    ]);

    expect(teamEventRows("t1")).toEqual([
      { id: first.id, ts: first.ts, type: "decision", member: "alex", fields: {} },
      {
        id: "n1",
        ts: "2030-01-01T00:00:00.000Z",
        type: "project",
        member: "nora",
        fields: {},
      },
    ]);
    expect(teamEventRows("t2").map((r) => r.id)).toEqual([other.id]);
    expect(teamEventRows("none")).toEqual([]);
  });

  test("leaves out what its author retracted, read again after the stream grew", () => {
    const kept = appendTeamEvent(home, alex, "decision", {});
    const gone = appendTeamEvent(home, alex, "decision", {});
    expect(teamEventRows("t1")).toHaveLength(2);

    retractTeamEvent(home, alex, gone.id);

    expect(teamEventRows("t1").map((r) => r.id)).toEqual([kept.id]);
    expect(verifySilver(teamEventsTable).every((m) => m.matches)).toBe(true);
  });

  test("team status counts the events held, their writers and types", () => {
    appendTeamEvent(home, alex, "decision", {});
    appendTeamEvent(home, alex, "decision", {});
    appendTeamEvent(home, { team: "t1", member: "nora" }, "ticket", {});
    const log = {
      team: "t1",
      state: { name: "acme", members: new Map(), roles: new Map(), epochs: [] },
      head: { n: 0, hash: "" },
      entries: [],
      raw: [],
    };
    const status = teamStatus(log);

    expect(status.events).toEqual({
      total: 3,
      writers: 2,
      types: { decision: 2, ticket: 1 },
    });
    expect(statusLines(status)).toContain(
      "Team events held: 3 from 2 writer(s) (2 decision, 1 ticket)"
    );
    expect(statusLines(teamStatus({ ...log, team: "t9" }))).toContain(
      "Team events held: none"
    );
  });

  test("another writer's retraction hides nothing", () => {
    const hers = appendTeamEvent(home, { team: "t1", member: "nora" }, "decision", {});
    appendTeamEvent(home, alex, "retracted", { event: hers.id });

    expect(
      readSilver(teamEventsTable)
        .get("t1")
        ?.map((r) => r.id)
    ).toEqual([hers.id]);
  });
});
