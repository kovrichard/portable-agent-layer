/** What the labelling child asks a model about one message, and what it stores. */

import { beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, resolve } from "node:path";
import { labelHandedOver } from "../src/hooks/handlers/reaction";
import { readTurns } from "../src/opinions/adaptation-turns";
import { CORRECTION_KINDS_VERSION } from "../src/opinions/correction-kind";
import { claudeReplying, writeFakeBin } from "./fixtures/fake-bin";
import { eventsOf, modelHome } from "./lib/shadow-judgments";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const SENT_AT = new Date(Date.now() - 60_000).toISOString();
const MESSAGE = "ci is not green btw";
const REPLY = "CI is green.";

interface Answers {
  reaction: object;
  check?: object;
  kind?: object;
}

let home: string;

beforeEach(() => {
  home = modelHome(import.meta.file, undefined);
});

const askedFile = () => resolve(home, "asked.txt");

/** A `claude` that answers each of the three questions, and keeps what it was asked. */
function claudeAnswers({ reaction, check = {}, kind = {} }: Answers): void {
  const reply = `(() => {
    const fs = require("node:fs");
    fs.appendFileSync(${JSON.stringify(askedFile())}, fs.readFileSync(0, "utf-8") + "\\n");
    const args = Bun.argv;
    const system = fs.readFileSync(args[args.indexOf("--system-prompt-file") + 1], "utf-8");
    if (system.includes("Name the kind of mistake")) return ${JSON.stringify(JSON.stringify(kind))};
    if (system.includes("A first reader labelled")) return ${JSON.stringify(JSON.stringify(check))};
    return ${JSON.stringify(JSON.stringify(reaction))};
  })()`;
  const bin = process.env.PATH?.split(delimiter)[0] ?? "";
  writeFakeBin(bin, "claude", claudeReplying(reply));
}

const base64 = (text: string) => Buffer.from(text).toString("base64");

async function labelled() {
  await labelHandedOver(["s1", base64(MESSAGE), base64(REPLY), SENT_AT]);

  return readTurns();
}

const questionsAsked = () =>
  eventsOf(home, "judge_call").map((e) => [
    e.caller,
    (e as unknown as { session: string }).session,
  ]);

const seen = { ts: SENT_AT, session: "s1", message: MESSAGE, replyEnd: REPLY };

test("a correction both readers see is stored with the kind of mistake", async () => {
  claudeAnswers({
    reaction: { reaction: "corrected", issue: "Said CI was green" },
    check: { reaction: "corrected", issue: "CI was red" },
    kind: { kind: "unverified-claim", suggested: "", description: "" },
  });

  expect(await labelled()).toEqual([
    {
      ...seen,
      reaction: "corrected",
      issue: "Said CI was green",
      confirmed: true,
      correctionKind: {
        kind: "unverified-claim",
        suggested: "",
        description: "",
        version: CORRECTION_KINDS_VERSION,
      },
    },
  ]);
  expect(questionsAsked()).toEqual([
    ["reaction", "s1"],
    ["correction-check", "s1"],
    ["correction-kind", "s1"],
  ]);
  const asked = readFileSync(askedFile(), "utf-8");
  expect(asked.split(MESSAGE)).toHaveLength(4);
  expect(asked.split(REPLY)).toHaveLength(4);
});

test("a correction the second reader does not see stays unconfirmed, and gets no kind", async () => {
  claudeAnswers({
    reaction: { reaction: "corrected", issue: "Said CI was green" },
    check: { reaction: "follow-up", issue: "" },
  });

  expect(await labelled()).toEqual([
    { ...seen, reaction: "corrected", issue: "Said CI was green", confirmed: false },
  ]);
  expect(questionsAsked()).toHaveLength(2);
});

test("a correction the first reader missed is stored as one", async () => {
  claudeAnswers({
    reaction: { reaction: "follow-up", issue: "" },
    check: { reaction: "corrected", issue: "CI was red" },
    kind: { kind: "unverified-claim", suggested: "", description: "" },
  });

  expect(await labelled()).toMatchObject([
    { reaction: "corrected", issue: "CI was red", confirmed: true },
  ]);
});

test("praise is stored after one question", async () => {
  claudeAnswers({ reaction: { reaction: "praised", issue: "" } });

  expect(await labelled()).toEqual([{ ...seen, reaction: "praised", issue: "" }]);
  expect(questionsAsked()).toEqual([["reaction", "s1"]]);
});

test("a message the model gives no label is not stored", async () => {
  claudeAnswers({ reaction: { reaction: "pleased" } });

  expect(await labelled()).toEqual([]);
  expect(readFileSync(resolve(home, "debug", "debug.log"), "utf-8")).not.toContain(
    "reaction:child"
  );
});

test("a turn that cannot be stored is an entry in the log, not a crash", async () => {
  claudeAnswers({ reaction: { reaction: "praised", issue: "" } });
  mkdirSync(resolve(home, "records"), { recursive: true });
  writeFileSync(
    resolve(home, "records", "labelled-turns"),
    "a file where the folder goes"
  );

  await labelHandedOver(["s1", base64(MESSAGE), base64(REPLY), SENT_AT]);

  expect(readFileSync(resolve(home, "debug", "debug.log"), "utf-8")).toContain(
    "ERROR reaction:child:"
  );
});
