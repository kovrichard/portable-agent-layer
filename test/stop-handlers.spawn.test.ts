import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, eventsSince } from "../src/bronze/events";
import { contentFor } from "../src/bronze/evidence";
import type { Message } from "../src/bronze/transcript";
import { runStopHandlers } from "../src/hooks/lib/stop";
import { addDraft, readRules } from "../src/opinions/adaptation-rules";
import { sandboxContextRuleDirs } from "./lib/context-rule-dirs";
import { removeOnceReleased } from "./lib/remove-once-released";
import { draftInput, draftWaitingSince } from "./lib/rules";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { testHome } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const HOME = testHome(import.meta.file);

function transcriptOf(...contents: string[]): Message[] {
  return contents.map((content, i) => ({
    role: i % 2 === 0 ? "user" : "assistant",
    content,
  }));
}

function cachePath(): string {
  return resolve(HOME, "state", "last-responses.json");
}

function readCache(): Record<string, { response: string; ts: string }> {
  return JSON.parse(readFileSync(cachePath(), "utf-8"));
}

function seedCache(entries: Record<string, { response: string; ts: string }>) {
  mkdirSync(resolve(HOME, "state"), { recursive: true });
  writeFileSync(cachePath(), JSON.stringify(entries), "utf-8");
}

beforeEach(() => {
  removeOnceReleased(HOME);
  mkdirSync(HOME, { recursive: true });
  process.env.PAL_HOME = HOME;
  sandboxContextRuleDirs(resolve(HOME, "agents"));
});

describe("runStopHandlers — transcript gate", () => {
  test("does nothing for a transcript with fewer than two messages", async () => {
    await runStopHandlers(transcriptOf("only one"), { sessionId: "s1" });

    expect(existsSync(cachePath())).toBe(false);
  });
});

describe("runStopHandlers — the final reply", () => {
  test("records the reply the agent handed over, not an earlier one still in the file", async () => {
    await runStopHandlers(transcriptOf("first ask", "a mid-turn note", "second ask"), {
      sessionId: "s-final",
      lastAssistantMessage: "the final answer",
    });

    const exchange = JSON.parse(
      readFileSync(resolve(HOME, "state", "last-exchange", "s-final.json"), "utf-8")
    );
    expect(exchange.userMessage).toBe("second ask");
    expect(exchange.assistantMessage).toBe("the final answer");
  });

  test("notes the final reply's shape, so the next turn is measured against it", async () => {
    await runStopHandlers(transcriptOf("ask", "draft"), {
      sessionId: "s-shape",
      lastAssistantMessage: "- one\n- two\n\nWhich do you want?",
    });

    const tracks = JSON.parse(
      readFileSync(resolve(HOME, "state", "interaction-sessions.json"), "utf-8")
    );
    expect(tracks["s-shape"].reply).toMatchObject({ listItems: 2, asked: true });
  });

  test("keeps what the agent thought on the way, read from the transcript's lines", async () => {
    const thought = { type: "thinking", thinking: "where is it defined?" };
    const line = JSON.stringify({ type: "assistant", message: { content: [thought] } });

    await runStopHandlers(transcriptOf("ask", "the answer"), {
      sessionId: "s-thought",
      turnLines: () => [line],
    });

    const [reply] = eventsSince("reply", new Date(0));
    expect(contentFor(String(reply?.id))?.thinking).toEqual(["where is it defined?"]);
  });

  test("records no reply for a stop that names no session", async () => {
    await runStopHandlers(transcriptOf("ask", "the answer"));

    expect(eventsSince("reply", new Date(0))).toEqual([]);
  });

  test("a reply that passes on a due reminder clears it for the day", async () => {
    await runStopHandlers(transcriptOf("ask", "draft"), {
      sessionId: "s-nudge",
      lastAssistantMessage:
        "Done. Learning analysis is due too: want me to run /pal-analyze?",
    });

    const shown = JSON.parse(
      readFileSync(resolve(HOME, "cache", "nudges-shown.json"), "utf-8")
    );
    expect(Object.keys(shown)).toEqual(["analyze"]);
  });

  test("a reply that names a waiting rule draft is an event, unless nobody reads it", async () => {
    const draft = addDraft(draftInput());
    const stop = (entrypoint: string) => {
      process.env.CLAUDE_CODE_ENTRYPOINT = entrypoint;

      return runStopHandlers(transcriptOf("ask", `pal cli rule approve ${draft.id}`), {
        sessionId: "s-draft",
      });
    };
    await stop("sdk-cli");
    expect(eventsSince("rule_draft_shown", new Date(0))).toEqual([]);
    await stop("cli");

    expect(eventsSince("rule_draft_shown", new Date(0))).toMatchObject([
      { rule: draft.id },
    ]);
  });

  test("a rule draft nobody answered lapses at the end of a turn", async () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    draftWaitingSince(daysAgo(20));

    for (let n = 19; n > 11; n--)
      appendEvent("turn", {}, { ts: daysAgo(n), session: `s${n}` });
    await runStopHandlers(transcriptOf("ask", "the answer"), { sessionId: "s-lapse" });

    expect(readRules().map((rule) => rule.status)).toEqual(["lapsed"]);
  });
});

describe("runStopHandlers — last-response cache", () => {
  test("caches the last assistant message under the session id", async () => {
    await runStopHandlers(transcriptOf("q", "the answer"), { sessionId: "sess-a" });

    expect(readCache()["sess-a"].response).toBe("the answer");
    expect(readCache()["sess-a"].ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  test("prefers an explicitly supplied last assistant message", async () => {
    await runStopHandlers(transcriptOf("q", "from transcript"), {
      sessionId: "sess-a",
      lastAssistantMessage: "supplied directly",
    });

    expect(readCache()["sess-a"].response).toBe("supplied directly");
  });

  test("writes no cache when there is no session id", async () => {
    await runStopHandlers(transcriptOf("q", "an answer"));

    expect(existsSync(cachePath())).toBe(false);
  });

  test("truncates a long response to 2000 characters", async () => {
    await runStopHandlers(transcriptOf("q", "x".repeat(5000)), { sessionId: "sess-a" });

    expect(readCache()["sess-a"].response).toHaveLength(2000);
  });

  test("overwrites the entry for the same session", async () => {
    await runStopHandlers(transcriptOf("q", "first"), { sessionId: "sess-a" });
    await runStopHandlers(transcriptOf("q", "second"), { sessionId: "sess-a" });

    const cache = readCache();
    expect(Object.keys(cache)).toEqual(["sess-a"]);
    expect(cache["sess-a"].response).toBe("second");
  });

  test("keeps entries belonging to other sessions", async () => {
    await runStopHandlers(transcriptOf("q", "one"), { sessionId: "sess-a" });
    await runStopHandlers(transcriptOf("q", "two"), { sessionId: "sess-b" });

    expect(Object.keys(readCache()).sort()).toEqual(["sess-a", "sess-b"]);
  });

  test("starts a fresh cache when the existing file is corrupt", async () => {
    mkdirSync(resolve(HOME, "state"), { recursive: true });
    writeFileSync(cachePath(), "{ not json", "utf-8");

    await runStopHandlers(transcriptOf("q", "recovered"), { sessionId: "sess-a" });

    expect(readCache()["sess-a"].response).toBe("recovered");
  });

  test("caps the cache at twenty sessions, evicting the oldest", async () => {
    const seeded: Record<string, { response: string; ts: string }> = {};

    for (let i = 0; i < 20; i++) {
      seeded[`old-${String(i).padStart(2, "0")}`] = {
        response: "r",
        ts: `2020-01-${String(i + 1).padStart(2, "0")}T00:00:00.000Z`,
      };
    }

    seedCache(seeded);

    await runStopHandlers(transcriptOf("q", "newest"), { sessionId: "fresh" });

    const cache = readCache();
    expect(Object.keys(cache)).toHaveLength(20);
    expect(cache.fresh).toBeDefined();
    expect(cache["old-00"]).toBeUndefined();
    expect(cache["old-19"]).toBeDefined();
  });

  test("leaves the cache untouched at exactly twenty sessions", async () => {
    const seeded: Record<string, { response: string; ts: string }> = {};

    for (let i = 0; i < 19; i++) {
      seeded[`keep-${String(i).padStart(2, "0")}`] = {
        response: "r",
        ts: `2020-01-${String(i + 1).padStart(2, "0")}T00:00:00.000Z`,
      };
    }

    seedCache(seeded);

    await runStopHandlers(transcriptOf("q", "twentieth"), { sessionId: "fresh" });

    const cache = readCache();
    expect(Object.keys(cache)).toHaveLength(20);
    expect(cache["keep-00"]).toBeDefined();
  });
});
