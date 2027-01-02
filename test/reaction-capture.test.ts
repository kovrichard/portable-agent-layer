/**
 * What a prompt hook hands to the background labelling child, and what it keeps
 * to itself. Driven through capturePrompt, the one call every agent's hook makes.
 */

import { beforeEach, describe, expect, mock, test } from "bun:test";
import * as childProcess from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { readSessionNames } from "../src/progress/session-names";
import { modelHome } from "./lib/shadow-judgments";

const guardedSpawn = childProcess.spawn as (...args: unknown[]) => unknown;
let spawned: string[][] | null = null;

mock.module("node:child_process", () => ({
  ...childProcess,
  spawn: (...args: unknown[]) => {
    if (!spawned) return guardedSpawn(...args);
    spawned.push(args[1] as string[]);

    return { unref: () => undefined };
  },
}));

const { capturePrompt } = await import("../src/hooks/lib/prompt-capture");

const SENT_AT = new Date("2027-01-02T10:00:00.000Z");
const fromBase64 = (text: string) => Buffer.from(text, "base64").toString("utf-8");

let home: string;

function repliesAre(cache: string): void {
  mkdirSync(resolve(home, "state"), { recursive: true });
  writeFileSync(resolve(home, "state", "last-responses.json"), cache);
}

beforeEach(() => {
  home = modelHome(import.meta.file, "");
  repliesAre(JSON.stringify({ s1: { response: "All tests pass." } }));
});

/** The labelling jobs started for one message, decoded. */
async function handedOver(message: string, session: string | null = "s1") {
  spawned = [];

  try {
    await capturePrompt(message, session ?? undefined, SENT_AT, "test");

    return spawned
      .filter(([script]) => basename(script) === "reaction.ts")
      .map(([, mode, from, text, reply, sentAt]) => ({
        mode,
        session: from,
        message: fromBase64(text),
        reply: fromBase64(reply),
        sentAt,
      }));
  } finally {
    spawned = null;
  }
}

const messagesHandedOver = async (message: string) =>
  (await handedOver(message)).map((job) => job.message);

describe("a message that answers a reply", () => {
  test("is handed over with its session, the reply and the time it was sent", async () => {
    expect(await handedOver("no, two tests still fail")).toEqual([
      {
        mode: "--sentiment",
        session: "s1",
        message: "no, two tests still fail",
        reply: "All tests pass.",
        sentAt: "2027-01-02T10:00:00.000Z",
      },
    ]);
  });

  test("goes without what the editor and PAL added to it", async () => {
    const typed = "why does this line fail?";
    const added =
      "<ide_selection>const x = 1;</ide_selection>\n\n<system-reminder>Now: Sat</system-reminder>\n\n";

    expect(await messagesHandedOver(`${added}${typed}`)).toEqual([typed]);
  });

  test("takes the end of a long reply, which is what it usually answers", async () => {
    repliesAre(
      JSON.stringify({ s1: { response: `start ${"x ".repeat(2000)}Shall I merge?` } })
    );
    const [{ reply }] = await handedOver("yes, merge it");

    expect(reply).toEndWith("Shall I merge?");
    expect(reply).not.toContain("start");
  });

  test.each([
    ["the shortest that says something", "wrong"],
    ["the longest a person types", "w".repeat(500)],
    ["a path in the middle", "use src/cli/index.ts for $HOME {not} `this`"],
    ["a single line break", "first line\nsecond line"],
  ])("is labelled: %s", async (_, message) => {
    expect(await messagesHandedOver(message)).toEqual([message]);
  });
});

describe("what says nothing about the reply is not labelled", () => {
  test.each([
    ["too short to read anything into", "okay"],
    ["longer than a reaction, so a pasted text or a brief", "w".repeat(501)],
    ["a slash command", "/clear the context"],
    ["a shell command", "$ git status --short"],
    ["pasted code", "`const x = 1;` from the file"],
    ["pasted JSON", '{"status": "failed"}'],
    ["several paragraphs", "first paragraph\n\nsecond paragraph"],
    [
      "a compaction summary",
      "This session is being continued from a previous conversation.",
    ],
    ["another session's message", "Another Claude session sent a message: done"],
    ["only what the editor added", "<ide_selection>const x = 1;</ide_selection>"],
  ])("%s", async (_, message) => {
    expect(await handedOver(message)).toEqual([]);
  });

  test("the first message of a session, which answers no reply", async () => {
    expect(await handedOver("fix the flaky upload test", "s2")).toEqual([]);
  });

  test("a message after a reply with no text", async () => {
    repliesAre(JSON.stringify({ s1: {} }));

    expect(await handedOver("fix the flaky upload test")).toEqual([]);
  });

  test("a message from an agent that names no session", async () => {
    expect(await handedOver("fix the flaky upload test", null)).toEqual([]);
  });

  test("any message, where no model can be asked", async () => {
    process.env.PATH = "";

    expect(await handedOver("no, two tests still fail")).toEqual([]);
  });
});

test("an unreadable reply cache costs the label and nothing else", async () => {
  repliesAre("{ cut off");

  expect(await handedOver("fix the flaky upload test")).toEqual([]);
  expect(readSessionNames().s1).toBeDefined();
});
