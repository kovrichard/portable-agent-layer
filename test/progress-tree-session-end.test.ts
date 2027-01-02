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

describe("what it leaves alone", () => {
  test("where a park by hand said it stopped", () => {
    openNode();
    const inThisSession = [undefined, undefined, SESSION] as const;
    appendEvent(scope(), "n1", "park", { stoppedAt: "By hand." }, ...inThisSession);
    appendEvent(scope(), "n1", "enter", {}, ...inThisSession);
    stopAt();
    expect(onlyNode().stoppedAt).toBe("By hand.");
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
