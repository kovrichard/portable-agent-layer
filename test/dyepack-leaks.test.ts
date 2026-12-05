import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { appendEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { dyepackLeaks } from "../src/safety/dyepack-leaks";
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
