import { describe, expect, test } from "bun:test";
import { appendEvent } from "../src/progress/progress-tree";
import { recordWhereSessionStopped } from "../src/progress/progress-tree-session-end";
import {
  openNode,
  paths,
  SESSION,
  scope,
  setting,
  startEachTestInAFreshHome,
  tree,
} from "./lib/progress-tree-auto-attach-fixture";

startEachTestInAFreshHome(import.meta.file);

const stopAt = (text = "Run the gates.") =>
  recordWhereSessionStopped(paths.folder, SESSION, text);

const onlyNode = () => {
  const nodes = [...tree().nodes.values()];
  expect(nodes).toHaveLength(1);

  return nodes[0];
};

describe("the copied line lands on the session's node as stopped-at", () => {
  test("the active node takes it and stays active", () => {
    openNode();
    stopAt();
    expect(onlyNode()).toMatchObject({ status: "active", stoppedAt: "Run the gates." });
  });

  test("a session with no node opens one and is on it", () => {
    stopAt();
    expect(onlyNode().stoppedAt).toBe("Run the gates.");
    expect(tree().active).toBe(onlyNode().id);
  });

  test("a later line replaces the earlier one", () => {
    openNode();
    stopAt();
    stopAt("Open the PR.");
    expect(onlyNode().stoppedAt).toBe("Open the PR.");
  });

  test("the same line on the next item the session works on is written there", () => {
    openNode();
    stopAt();
    openNode("n2");
    stopAt();
    expect(tree().nodes.get("n2")?.stoppedAt).toBe("Run the gates.");
  });
});

const inThisSession = [undefined, undefined, SESSION] as const;
const inAnother = [undefined, undefined, "other"] as const;
const noteOf = (id: string) => tree().nodes.get(id)?.stoppedAt;
const byHandInAnother = () =>
  appendEvent(scope(), "n1", "stopped", { text: "By hand." }, ...inAnother);

describe("a note by hand of another session", () => {
  test("stays on the session's own item", () => {
    openNode();
    byHandInAnother();
    stopAt();
    expect(noteOf("n1")).toBe("By hand.");
  });

  test("stays when the session only entered the item after it", () => {
    appendEvent(scope(), "n1", "open", { title: "Work", parent: null }, ...inAnother);
    byHandInAnother();
    appendEvent(scope(), "n1", "enter", {}, ...inThisSession);
    stopAt();
    expect(noteOf("n1")).toBe("By hand.");
  });

  test("stays when the session recorded work only before it", () => {
    openNode();
    appendEvent(scope(), "n1", "decide", { text: "Retry twice." }, ...inThisSession);
    byHandInAnother();
    stopAt();
    expect(noteOf("n1")).toBe("By hand.");
  });

  test("gives way once the session recorded work on the item after it", () => {
    openNode();
    byHandInAnother();
    appendEvent(scope(), "n1", "decide", { text: "Retry twice." }, ...inThisSession);
    stopAt();
    expect(noteOf("n1")).toBe("Run the gates.");
  });

  test("stays when the work after it was on another item", () => {
    openNode();
    openNode("n2");
    byHandInAnother();
    appendEvent(scope(), "n2", "decide", { text: "Retry twice." }, ...inThisSession);
    appendEvent(scope(), "n1", "enter", {}, ...inThisSession);
    stopAt();
    expect(noteOf("n1")).toBe("By hand.");
  });
});

describe("a session that finished a child item", () => {
  const finishChild = () => {
    const child = { title: "Detour", parent: "n1" };
    appendEvent(scope(), "n2", "open", child, ...inThisSession);
    appendEvent(scope(), "n2", "done", {}, ...inThisSession);
    expect(tree().active).toBe("n1");
  };

  test("leaves nothing on the parent it never worked on, with or without a note there", () => {
    appendEvent(scope(), "n1", "open", { title: "Work", parent: null }, ...inAnother);
    appendEvent(scope(), "n1", "park", {}, ...inAnother);
    finishChild();
    stopAt();
    expect(noteOf("n1")).toBeNull();

    byHandInAnother();
    stopAt();
    expect(noteOf("n1")).toBe("By hand.");
    expect(tree().nodes.size).toBe(2);
  });

  test("leaves its note on the parent when it worked there too", () => {
    openNode();
    finishChild();
    stopAt();
    expect(noteOf("n1")).toBe("Run the gates.");
  });
});

describe("a session whose item another one entered", () => {
  const entered = () => appendEvent(scope(), "n1", "enter", {}, ...inAnother);

  test("still leaves its notes there, and the other keeps the item", () => {
    openNode();
    stopAt();
    entered();
    stopAt("Open the PR.");
    expect(onlyNode().stoppedAt).toBe("Open the PR.");
    expect(tree().lanes.get("other")).toBe("n1");
  });

  test("has it back once the other went on to something else", () => {
    openNode();
    entered();
    appendEvent(scope(), "n2", "open", { title: "Next", parent: null }, ...inAnother);
    stopAt();
    expect(noteOf("n1")).toBe("Run the gates.");
    expect(tree().active).toBe("n1");
  });

  test("leaves the other's note by hand", () => {
    openNode();
    entered();
    byHandInAnother();
    stopAt();
    expect(onlyNode().stoppedAt).toBe("By hand.");
  });

  test("leaves nothing once the other finished it", () => {
    openNode();
    entered();
    appendEvent(scope(), "n1", "done", {}, ...inAnother);
    stopAt();
    expect(onlyNode()).toMatchObject({ status: "done", stoppedAt: null });
  });
});

describe("what the session did in another project", () => {
  test("is no reason to leave no note here", () => {
    appendEvent(
      "elsewhere",
      "n9",
      "open",
      { title: "W", parent: null },
      ...inThisSession
    );
    stopAt();
    expect(onlyNode().stoppedAt).toBe("Run the gates.");
  });

  test("does not count for an item here that has the same id", () => {
    openNode();
    appendEvent(
      "elsewhere",
      "n1",
      "open",
      { title: "W", parent: null },
      ...inThisSession
    );
    appendEvent("elsewhere", "n1", "stopped", { text: "There." }, ...inThisSession);
    stopAt();
    expect(onlyNode().stoppedAt).toBe("Run the gates.");
  });
});

describe("what it leaves alone", () => {
  test("where a park by hand said it stopped", () => {
    openNode();
    appendEvent(scope(), "n1", "park", { stoppedAt: "By hand." }, ...inThisSession);
    appendEvent(scope(), "n1", "enter", {}, ...inThisSession);
    stopAt();
    expect(onlyNode().stoppedAt).toBe("By hand.");
  });

  test.each([
    ["parked", "park", {}],
    ["set waiting", "wait", { on: "the vendor" }],
  ] as const)("an item the session itself %s", (_, type, how) => {
    openNode();
    appendEvent(scope(), "n1", type, how, ...inThisSession);
    stopAt();
    expect(onlyNode().stoppedAt).toBeNull();
    expect(tree().active).toBeNull();
  });

  test("an empty line writes nothing", () => {
    stopAt("");
    expect(tree().nodes.size).toBe(0);
  });

  test("an install still holding the old off switch records anyway", () => {
    setting(false);
    stopAt();
    expect(onlyNode().stoppedAt).toBe("Run the gates.");
  });
});
