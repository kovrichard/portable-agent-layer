import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { appendEvent, type LoggedEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import {
  dyepackLeaks,
  type Leak,
  leakLines,
  leakReport,
} from "../src/safety/dyepack-leaks";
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

  test("keeps each touch's tool and each plant's machine", () => {
    plant(0, "canary-a", "session-1");
    touch(5, "session-2", "read");
    hit(30, "canary-a");
    const [leak] = dyepackLeaks();

    expect([leak?.touches[0]?.tool, typeof leak?.plant?.machine]).toEqual([
      "Bash",
      "string",
    ]);
  });

  test("leaves out a touch at the moment the next canary was planted", () => {
    plant(0, "canary-a", "session-1");
    plant(10, "canary-b", "session-2");
    touch(10, "session-2", "read");
    hit(30, "canary-a");

    expect(touchesOf("canary-a")).toEqual([]);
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

  test("keeps a hit whose canary no plant here carries, with no plant or touches", () => {
    plant(0, "canary-a", "session-1");
    touch(5, "session-1", "read");
    hit(30, "canary-elsewhere");
    const [leak] = dyepackLeaks();

    expect([leak?.plant, leak?.liveUntil, leak?.touches]).toEqual([null, null, []]);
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

describe("joining events from several machines, synced out of order", () => {
  const event = (type: string, ts: string, more: Record<string, unknown>) =>
    row({ type, ts, machine: "m1", kind: "kube", ...more });
  const hitOf = (canaryId: string, ts: string) =>
    event("honeytoken_triggered", ts, { canaryId });

  test("ends the window only at a plant on the plant's own machine", () => {
    const trail = [
      event("honeytoken_planted", "T0", { canaryId: "c1" }),
      event("honeytoken_planted", "T1", { canaryId: "c2", machine: "m2" }),
      event("honeytoken_touched", "T2", { session: "s", how: "read" }),
    ];

    expect(dyepackLeaks([hitOf("c1", "T9")], trail)[0]?.touches).toHaveLength(1);
  });

  test("orders the trail by time before finding the window", () => {
    const trail = [
      event("honeytoken_planted", "T0", { canaryId: "c1" }),
      event("honeytoken_planted", "T5", { canaryId: "c3" }),
      event("honeytoken_touched", "T4", { session: "s", how: "read" }),
      event("honeytoken_planted", "T3", { canaryId: "c2" }),
      event("honeytoken_touched", "T2", { session: "s", how: "read" }),
    ];
    const [leak] = dyepackLeaks([hitOf("c1", "T9")], trail);

    expect([leak?.liveUntil, leak?.touches.length]).toEqual(["T3", 1]);
  });

  test("orders hits newest first whatever order they were recorded in", () => {
    const hits = [hitOf("c1", "T5"), hitOf("c2", "T7"), hitOf("c3", "T6")];

    expect(dyepackLeaks(hits, []).map((l) => l.hit.canaryId)).toEqual(["c2", "c3", "c1"]);
  });
});

describe("suspecting calls that ran someone else's code", () => {
  const event = (type: string, ts: string, more: Record<string, unknown>) =>
    row({ type, ts, machine: "m1", kind: "kube", ...more });
  const call = (ts: string, programs: string[] | undefined, more = {}) =>
    event("tool_call", ts, { session: "s", tool: "Bash", programs, ...more });
  const trail = [
    event("honeytoken_planted", "T1", { canaryId: "c1" }),
    event("honeytoken_planted", "T5", { canaryId: "c2" }),
  ];
  const suspectsOf = (calls: LoggedEvent[]) =>
    dyepackLeaks(
      [event("honeytoken_triggered", "T9", { canaryId: "c1" })],
      trail,
      calls
    )[0]?.suspects.map((c) => c.ts);

  test.each([
    "npm",
    "npx",
    "pnpm",
    "yarn",
    "bun",
    "bunx",
    "pip",
    "pip3",
    "pipx",
    "uv",
    "uvx",
    "poetry",
    "cargo",
    "go",
    "gem",
    "bundle",
    "composer",
    "make",
    "sh",
    "bash",
    "python",
    "python3",
    "node",
    "deno",
    "docker",
  ])("counts %s as running someone else's code", (program) => {
    expect(suspectsOf([call("T2", [program])])).toEqual(["T2"]);
  });

  test("names an installer run while the canary was live", () => {
    expect(suspectsOf([call("T2", ["cd", "npm"])])).toEqual(["T2"]);
  });

  test("leaves out calls before the plant, after the next one, or at its moment", () => {
    expect(
      suspectsOf([call("T0", ["npm"]), call("T5", ["npm"]), call("T6", ["npm"])])
    ).toEqual([]);
  });

  test("leaves out calls on another machine, and calls that ran only your own tools", () => {
    expect(
      suspectsOf([
        call("T2", ["npm"], { machine: "m2" }),
        call("T3", ["git", "ls"]),
        call("T4", undefined, { tool: "Read" }),
      ])
    ).toEqual([]);
  });

  test("orders suspects by time whatever order they were synced in", () => {
    expect(suspectsOf([call("T4", ["make"]), call("T2", ["uv"])])).toEqual(["T2", "T4"]);
  });

  test("prints suspects per session, counting each program that runs others' code", () => {
    const suspects = [
      call("T2", ["cd", "npm"]),
      call("T3", ["npm", "bash"]),
      call("T4", ["pip"], { session: null }),
    ];

    expect(leakLines(leak({ suspects })).slice(-3)).toEqual([
      "  Calls that ran someone else's code while it was live; their child processes are invisible to hooks:",
      "  session s: npm ×2, bash ×1, first at T2",
      "  no session: pip ×1, first at T4",
    ]);
  });

  test("prints no suspect heading when nothing ran others' code", () => {
    expect(leakLines(leak()).at(-1)).toBe("  No tool call touched it while it was live.");
  });
});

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
  suspects: [],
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
      "  No tool call touched it while it was live.",
    ]);
  });

  test("reports every leak's lines in turn, and says so when there is none", () => {
    expect(leakReport([leak({ plant: null }), leak({ plant: null })])).toHaveLength(4);
    expect(leakReport([])).toEqual([
      "No stolen decoy has been used. Run hits to pull new ones.",
    ]);
  });

  test("says so when no plant here carries the canary", () => {
    expect(leakLines(leak({ plant: null })).slice(1)).toEqual([
      "  No plant of this canary in the audit trail: another machine planted it, or it predates canary ids.",
    ]);
  });
});
