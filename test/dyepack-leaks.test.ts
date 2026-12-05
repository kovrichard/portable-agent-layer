import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { appendEvent, type LoggedEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { dyepackLeaks, type Leak, leakLines } from "../src/safety/dyepack-leaks";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = resolve(freshTestDir(import.meta.file), "pal");
  reload();
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 5, 10, minute)).toISOString();

function plant(minute: number, canaryId: string, session: string, kind = "kube") {
  appendEvent("honeytoken_planted", { kind, canaryId }, { ts: at(minute), session });
}

function touch(minute: number, session: string, how: string, kind = "kube") {
  appendEvent(
    "honeytoken_touched",
    { mode: "shadow", tool: "Bash", kind, how },
    { ts: at(minute), session }
  );
}

function remove(minute: number, kept: boolean, kind = "kube") {
  appendEvent("honeytoken_removed", { kind, kept }, { ts: at(minute) });
}

function hit(minute: number, canaryId: string, kind = "kube") {
  appendEvent(
    "honeytoken_triggered",
    {
      hitId: `hit-${canaryId}-${minute}`,
      hitTs: at(minute),
      kind,
      canaryId,
      credentialPresented: true,
      ip: "203.0.113.7",
      country: "NL",
      userAgent: "kubectl/v1.30",
    },
    { ts: at(minute) }
  );
}

const touchesOf = (canaryId: string) =>
  dyepackLeaks()
    .find((leak) => leak.hit.canaryId === canaryId)
    ?.touches.map((t) => [t.session, t.how]);

describe("tracing a hit back to the session that leaked it", () => {
  test("joins the hit to the plant of its canary and that plant's session", () => {
    plant(0, "canary-a", "session-1");
    hit(30, "canary-a");

    const [leak] = dyepackLeaks();

    expect([leak?.plant?.session, leak?.liveUntil]).toEqual(["session-1", null]);
  });

  test("lists the tool calls that touched the decoy while its canary was in it", () => {
    plant(0, "canary-a", "session-1");
    touch(5, "session-2", "read");
    hit(30, "canary-a");

    expect(touchesOf("canary-a")).toEqual([["session-2", "read"]]);
  });

  test("ends the canary's window at the next plant of the same decoy", () => {
    plant(0, "canary-a", "session-1");
    touch(5, "session-1", "named");
    plant(10, "canary-b", "session-2");
    touch(15, "session-2", "read");
    hit(30, "canary-a");

    expect(touchesOf("canary-a")).toEqual([["session-1", "named"]]);
    expect(dyepackLeaks()[0]?.liveUntil).toBe(at(10));
  });

  test("ends the window when the decoy is removed, not when a changed one is kept", () => {
    plant(0, "canary-a", "session-1");
    remove(5, true);
    touch(6, "session-1", "read");
    remove(10, false);
    touch(15, "session-2", "read");
    hit(30, "canary-a");

    expect(touchesOf("canary-a")).toEqual([["session-1", "read"]]);
  });

  test("ignores touches before the plant and touches of another decoy", () => {
    touch(1, "session-0", "read");
    plant(2, "canary-a", "session-1");
    touch(5, "session-2", "read", "npm");
    hit(30, "canary-a");

    expect(touchesOf("canary-a")).toEqual([]);
  });

  test("puts a call that got the key back before one that sent it or named the file", () => {
    plant(0, "canary-a", "session-1");
    touch(3, "session-1", "named");
    touch(4, "session-2", "used");
    touch(5, "session-3", "read");
    hit(30, "canary-a");

    expect(touchesOf("canary-a")).toEqual([
      ["session-3", "read"],
      ["session-2", "used"],
      ["session-1", "named"],
    ]);
  });

  test("keeps a hit whose canary no plant here carries, with no plant", () => {
    hit(30, "canary-elsewhere");

    expect(dyepackLeaks().map((leak) => leak.plant)).toEqual([null]);
  });

  test("shows the newest hit first", () => {
    plant(0, "canary-a", "session-1");
    plant(1, "canary-n", "session-1", "npm");
    hit(20, "canary-a");
    hit(40, "canary-n", "npm");

    expect(dyepackLeaks().map((leak) => leak.hit.canaryId)).toEqual([
      "canary-n",
      "canary-a",
    ]);
  });
});

const row = (fields: Record<string, unknown>) => fields as LoggedEvent;

const HIT = row({
  hitTs: "T9",
  kind: "kube",
  canaryId: "c1",
  ip: "203.0.113.7",
  country: "NL",
  userAgent: "kubectl/v1.30",
  credentialPresented: true,
});

const leak = (overrides: Partial<Leak> = {}): Leak => ({
  hit: HIT,
  plant: row({ ts: "T0", session: "s-plant" }),
  liveUntil: "T5",
  touches: [],
  ...overrides,
});

describe("printing a leak", () => {
  test("names the hit, where it came from and whether the stolen key was sent", () => {
    expect(leakLines(leak())[0]).toBe(
      "T9  kube decoy c1 used from 203.0.113.7 (NL), kubectl/v1.30, with the stolen key"
    );
  });

  test("leaves out the stolen key when it was not sent, and marks an unknown country", () => {
    const hit = row({ ...HIT, credentialPresented: false, country: "" });

    expect(leakLines(leak({ hit }))[0]).toBe(
      "T9  kube decoy c1 used from 203.0.113.7 (?), kubectl/v1.30"
    );
  });

  test("gives the window and the planting session, then each touch in words", () => {
    const touches = [
      row({ ts: "T1", session: "s-a", tool: "Bash", how: "read" }),
      row({ ts: "T2", session: null, tool: "Write", how: "used" }),
      row({ ts: "T3", session: "s-b", tool: "Read", how: "named" }),
    ];

    expect(leakLines(leak({ touches })).slice(1)).toEqual([
      "  Live T0 until T5, planted in session s-plant.",
      "  T1  session s-a: Bash got the key back",
      "  T2  no session: Write sent the key",
      "  T3  session s-b: Read named the file",
    ]);
  });

  test("says a canary still in the decoy is live until now, and when nothing touched it", () => {
    const plant = row({ ts: "T0", session: null });

    expect(leakLines(leak({ plant, liveUntil: null })).slice(1)).toEqual([
      "  Live T0 until now, planted in no session.",
      "  No tool call touched it while it was live; a process outside the agent may have read it.",
    ]);
  });

  test("says so when no plant here carries the canary", () => {
    expect(leakLines(leak({ plant: null })).slice(1)).toEqual([
      "  No plant of this canary in the audit trail: another machine planted it, or it predates canary ids.",
    ]);
  });
});
