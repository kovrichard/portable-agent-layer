import { beforeEach, describe, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { shareTexts, shareTextsTable } from "../src/silver/share-texts";
import { verifySilver } from "../src/silver/silver";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const SINCE = new Date("2026-11-01T00:00:00.000Z");

const decide = (id: string, ts: string, text: string) =>
  appendEvent("decision", { words: 2 }, { id, ts, content: { text } });

describe("share texts", () => {
  test("hold each shareable event's text by id, and no other type's", () => {
    decide("d1", "2026-11-02T10:00:00.000Z", "ship the report");
    appendEvent(
      "pal_bug_signal",
      { trigger: "t", surface: "", verdict: null },
      { id: "b1", content: { text: "not shareable" } }
    );

    expect([...shareTexts(SINCE)]).toEqual([["d1", '{"text":"ship the report"}']]);
  });

  test("text written after a read joins the kept month, which matches a full rebuild", () => {
    decide("d1", "2026-11-02T10:00:00.000Z", "one");
    shareTexts(SINCE);
    decide("d2", "2026-11-03T10:00:00.000Z", "two");

    expect([...shareTexts(SINCE).keys()]).toEqual(["d1", "d2"]);
    expect(verifySilver(shareTextsTable)).toEqual([{ month: "2026-11", matches: true }]);
  });

  test("months before `since` are not read", () => {
    decide("old", "2026-10-02T10:00:00.000Z", "old");
    decide("new", "2026-11-02T10:00:00.000Z", "new");

    expect([...shareTexts(SINCE).keys()]).toEqual(["new"]);
  });
});
