import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { rateAdvice, unratedAdvice } from "../src/advisor/ratings";
import { appendEvent, eventsSince } from "../src/bronze/events";
import { advisorStatus, rateFromCli } from "../src/cli/advise";
import { reload } from "../src/core/settings";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const HOME = testHome(import.meta.file);

function given(id: string, advice: string): void {
  appendEvent(
    "advisor_call",
    { adviceChars: advice.length, failure: advice ? null : "off" },
    { id, session: "s-1", content: { advice } }
  );
}

beforeEach(() => {
  process.env.PAL_HOME = HOME;
  removeOnceReleased(HOME);
  mkdirSync(HOME, { recursive: true });
  reload();
});

describe("rating advice", () => {
  test("lists answered advice with its text, and not refusals", () => {
    given("aaa-1", "Read the callback first.");
    given("bbb-2", "");

    expect(unratedAdvice()).toMatchObject([
      { id: "aaa-1", session: "s-1", advice: "Read the callback first." },
    ]);
  });

  test("a verdict by id prefix is logged and drops the advice from the list", () => {
    given("aaa-1", "one");
    given("ccc-3", "two");

    expect(rateFromCli("aaa", "useful")).toBe("Rated aaa-1 useful.");
    expect(eventsSince("advisor_rating", new Date(0))).toMatchObject([
      { adviceId: "aaa-1", verdict: "useful", session: "s-1" },
    ]);
    expect(unratedAdvice().map((a) => a.id)).toEqual(["ccc-3"]);
  });

  test("refuses a verdict other than useful or noise, an unknown id and an ambiguous prefix", () => {
    given("aaa-1", "one");
    given("aaa-2", "two");

    expect(() => rateFromCli("aaa-1", "great")).toThrow("useful or noise");
    expect(() => rateAdvice("zzz", "noise")).toThrow("No unrated advice has the id zzz");
    expect(() => rateAdvice("aaa", "noise")).toThrow("matches 2 advice ids");
    expect(eventsSince("advisor_rating", new Date(0))).toEqual([]);
  });

  test("with nothing left it says so", () => {
    expect(rateFromCli()).toBe("Every advice is rated.");
  });
});

describe("advisorStatus", () => {
  test("names every agent, and which ones are not supported yet", () => {
    writeFileSync(
      resolve(HOME, "settings.json"),
      JSON.stringify({ advisor: { claude: "claude-x-1", codex: "large" } })
    );
    reload();
    const lines = advisorStatus().split("\n");

    expect(lines).toHaveLength(6);
    expect(lines[0]).toMatch(/^claude\s+claude-x-1 \(pinned\)$/);
    expect(lines.find((l) => l.startsWith("codex"))).toMatch(
      /large \(not supported yet\)$/
    );
    expect(lines.find((l) => l.startsWith("cursor"))).toMatch(
      /off \(not supported yet\)$/
    );
  });
});
