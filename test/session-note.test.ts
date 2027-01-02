import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeDir } from "../src/bronze/bronze";
import type { Message } from "../src/bronze/transcript";
import { CLOSING_MARK } from "../src/core/closing-line";
import { identity } from "../src/core/settings";
import { noteSessionEnd } from "../src/hooks/handlers/session-note";
import { appendEvent, readEvents } from "../src/progress/progress-tree";
import { writeSessionName } from "../src/progress/session-names";
import { appendProjectHistory, readProjectHistory } from "../src/progress/work-tracking";
import {
  openNode,
  paths,
  SESSION,
  scope,
  startEachTestInAFreshHome,
  tree,
} from "./lib/progress-tree-auto-attach-fixture";

startEachTestInAFreshHome(import.meta.file);

const PAD = "x".repeat(700);

/** Three turns, long enough to be worth a note; the last reply is the one given. */
function sessionEndingWith(reply: string): Message[] {
  return [1, 2, 3].flatMap((turn) => [
    { role: "user", content: `ask ${turn} ${PAD}` },
    { role: "assistant", content: turn === 3 ? reply : "Looked." },
  ]);
}

const closing = (text: string) => `${CLOSING_MARK} ${identity().ai.name}: ${text}`;
const endsWith = (reply: string) => noteSessionEnd(sessionEndingWith(reply), SESSION);
const stoppedAt = () => [...tree().nodes.values()].map((node) => node.stoppedAt);
const notes = () => readEvents().filter((event) => event.type === "stopped");
const byHand = (text: string) =>
  appendEvent(scope(), "n1", "stopped", { text }, undefined, undefined, SESSION);

describe("a session that left no note of its own", () => {
  test("gets its last closing line as the stopped-at, marked as PAL's", () => {
    openNode();
    endsWith(`Long work.\n\n${closing("The upload test passes, the docs are left.")}`);

    expect(stoppedAt()).toEqual(["The upload test passes, the docs are left."]);
    expect(notes()).toMatchObject([{ auto: true, session: SESSION }]);
  });

  test("gets it from the newest earlier reply that has one, when the last has none", () => {
    openNode();
    const session = sessionEndingWith("Let me look at the docs.");
    session[1].content = closing("The upload test fails.");
    session[3].content = closing("The upload test passes.");
    noteSessionEnd(session, SESSION);

    expect(stoppedAt()).toEqual(["The upload test passes."]);
  });

  test("gets the start of its last reply when no reply has one", () => {
    openNode();
    endsWith("══════ PAL | NATIVE ══════\n\n## Result\n\n- The **upload** test passes.");

    expect(stoppedAt()).toEqual(["Result The upload test passes."]);
  });

  test.each([
    ["**`foo.ts`** now retries", "`foo.ts` now retries"],
    ["`--fast` skips the slow tests", "`--fast` skips the slow tests"],
    ["### The upload test passes", "The upload test passes"],
    ["###The upload test passes", "The upload test passes"],
    ["> ## **Done**: see #12", "Done: see #12"],
    ["#12 is merged", "#12 is merged"],
    ["**`a.ts`** reads\n### Left\n1. ***`b.ts`***", "`a.ts` reads Left *`b.ts`*"],
    ["---\n| a |\n|---|\n```ts\n***\nAll read.", "| a | All read."],
  ])("gets the words of %j without their marks", (reply, words) => {
    openNode();
    endsWith(reply);

    expect(stoppedAt()).toEqual([words]);
  });

  test("gets a long start cut at a sentence, or else at a word", () => {
    openNode();
    const sentence = `The upload test passes ${"again ".repeat(25)}now.`;
    endsWith(`${sentence} ${"More words follow here ".repeat(20)}`);
    expect(stoppedAt()).toEqual([sentence]);

    endsWith(`Short. ${"word ".repeat(100)}`);
    expect(stoppedAt()[0]).toMatch(/^Short\. (word )+word…$/);
    expect(stoppedAt()[0]?.length).toBeLessThanOrEqual(240);
  });

  test("gets a node under the session's name when it opened none", () => {
    writeSessionName(SESSION, "Upload Test Repair");
    endsWith(closing("The upload test passes."));

    expect([...tree().nodes.values()]).toMatchObject([
      { title: "Upload Test Repair", stoppedAt: "The upload test passes." },
    ]);
  });

  test("gets each new line once", () => {
    openNode();
    endsWith(closing("First."));
    endsWith(closing("First."));
    endsWith(closing("Second."));

    expect(notes()).toHaveLength(2);
    expect(stoppedAt()).toEqual(["Second."]);
  });
});

describe("a session that left one", () => {
  test("keeps what it wrote by hand", () => {
    openNode();
    byHand("By hand.");
    endsWith(closing("Copied."));

    expect(stoppedAt()).toEqual(["By hand."]);
  });

  test("gets no new node once it finished its own", () => {
    openNode();
    appendEvent(scope(), "n1", "done", {}, undefined, undefined, SESSION);
    endsWith(closing("Copied."));

    expect([...tree().nodes.keys()]).toEqual(["n1"]);
  });
});

describe("a short session leaves nothing", () => {
  const nothingWritten = () => {
    expect(readEvents()).toEqual([]);
    expect(readProjectHistory(paths.folder)).toEqual([]);
  };

  test("under six messages", () => {
    const [ask, , ...rest] = sessionEndingWith(closing("Done."));
    noteSessionEnd([ask, ...rest], SESSION);
    nothingWritten();
  });

  test("under three messages from the user", () => {
    const [ask, ...rest] = sessionEndingWith(closing("Done."));
    noteSessionEnd([{ ...ask, role: "assistant" }, ...rest], SESSION);
    nothingWritten();
  });

  test("under two thousand characters", () => {
    const short = sessionEndingWith("Done.").map(({ role }) => ({ role, content: "hm" }));
    noteSessionEnd(short, SESSION);
    nothingWritten();
  });
});

describe("the project's history", () => {
  const linesWritten = () => {
    const [file] = readdirSync(storeDir("unbound-history"));
    const written = readFileSync(resolve(storeDir("unbound-history"), file), "utf-8");

    return written
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  };

  test("gets one line per session and day, with the session's name", () => {
    writeSessionName(SESSION, "Upload Test Repair");
    endsWith(closing("First."));
    endsWith(closing("Second."));

    expect(readProjectHistory(paths.folder)).toEqual([
      {
        date: new Date().toISOString().slice(0, 10),
        title: "Upload Test Repair",
        session: SESSION,
      },
    ]);
    expect(linesWritten()).toHaveLength(1);
  });

  test("gets a line of its own for a second session on the same day", () => {
    endsWith(closing("First."));
    noteSessionEnd(sessionEndingWith(closing("Second.")), "other");

    expect(readProjectHistory(paths.folder).map((entry) => entry.session)).toEqual([
      SESSION,
      "other",
    ]);
  });

  test("gets a new line on a new day of the same session", () => {
    const today = new Date().toISOString().slice(0, 10);
    const earlier = { date: "2026-10-01", title: "Work", session: SESSION };
    appendProjectHistory(paths.folder, earlier);
    endsWith(closing("First."));

    expect(linesWritten()).toMatchObject([earlier, { date: today, session: SESSION }]);
  });

  test("gets it also when the note was written by hand", () => {
    openNode();
    byHand("By hand.");
    endsWith(closing("Copied."));

    expect(readProjectHistory(paths.folder)).toHaveLength(1);
  });
});
