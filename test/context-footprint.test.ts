import { beforeEach, describe, expect, test } from "bun:test";
import { contextFootprint } from "../src/tools/lib/context/footprint";
import { footprintLines } from "../src/tools/lib/context/render";
import { budapestHome, event } from "./lib/wrapped-events";

beforeEach(() => {
  budapestHome(import.meta.file);
});

const hookRun = (
  session: string,
  hook: string,
  outputChars: number | undefined,
  part?: string
) =>
  event(
    "hook_run",
    { hook, event: "UserPromptSubmit", part: part ?? null, outputChars },
    { session, ts: "2026-06-02T10:00:00.000Z" }
  );

const injected = (session: string) =>
  event(
    "context_injected",
    { instructionsChars: 400, semiStaticChars: 200, dynamicChars: 100 },
    { session, ts: "2026-06-01T10:00:00.000Z" }
  );

describe("the context footprint", () => {
  test("averages each hook's output over the sessions measured, largest first", () => {
    const footprint = contextFootprint(
      [
        hookRun("a", "UserPromptOrchestrator", 300),
        hookRun("a", "UserPromptOrchestrator", 100),
        hookRun("b", "UserPromptOrchestrator", 200),
        hookRun("b", "PostToolOrchestrator", 50, "ledger"),
      ],
      [],
      []
    );

    expect(footprint.rows).toEqual([
      {
        source: "UserPromptSubmit hook UserPromptOrchestrator",
        charsPerSession: 300,
        note: "1.5 runs, 200 chars each",
      },
      {
        source: "UserPromptSubmit hook PostToolOrchestrator:ledger",
        charsPerSession: 25,
        note: "0.5 runs, 50 chars each",
      },
    ]);
    expect(footprint.hookSessions).toBe(2);
    expect(footprint.hookSince).toBe("2026-06-02");
  });

  test("skips runs logged before output was counted, silent hooks and LoadContext", () => {
    const footprint = contextFootprint(
      [
        hookRun("a", "Old", undefined),
        hookRun("a", "Silent", 0),
        hookRun("a", "LoadContext", 5000),
      ],
      [],
      []
    );

    expect(footprint.rows).toEqual([]);
    expect(footprint.hookSessions).toBe(1);
  });

  test("sizes the skill and subagent listings by name and description", () => {
    const footprint = contextFootprint(
      [injected("s")],
      [{ name: "abc", description: "x".repeat(94) }],
      [{ name: "a", description: "b" }]
    );

    expect(footprint.rows.map((row) => [row.source, row.charsPerSession])).toEqual([
      ["Instructions file (CLAUDE.md / AGENTS.md)", 400],
      ["Semi-static imports (opinions, steering)", 200],
      ["Skill listing", 101],
      ["Session-start reminder (progress, projects)", 100],
      ["Subagent listing", 6],
    ]);
    expect(footprint.hookSince).toBeNull();
  });

  test("renders a total and says when no hook output is measured yet", () => {
    const lines = footprintLines(contextFootprint([injected("s")], [], []), 30);

    expect(lines).toContain(`  ${"700".padStart(10)} ${"175".padStart(9)}  Total`);
    expect(lines.join("\n")).toContain("no hook runs measured yet");
  });
});
