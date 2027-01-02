import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { appendEvent, type LoggedEvent } from "../src/bronze/events";
import { contextCommand } from "../src/cli/context";
import {
  contextFootprintSince,
  contextFootprintTable,
  type HookHour,
} from "../src/silver/context-footprint";
import { forgetSilver, readSilver } from "../src/silver/silver";
import { runCommand } from "../src/tools/lib/command";
import { contextFootprint, type Listing } from "../src/tools/lib/context/footprint";
import { footprintLines } from "../src/tools/lib/context/render";
import { budapestHome, event } from "./lib/wrapped-events";

let home: string;

beforeEach(() => {
  home = budapestHome(import.meta.file);
});

/** The footprint of these events, as the silver table holds them. */
const footprintOf = (events: LoggedEvent[], listings: Listing[]) =>
  contextFootprint(
    contextFootprintTable.combine([contextFootprintTable.fromMonth(events)]),
    listings
  );

const hookRun = (
  session: string | null,
  hook: string,
  contextChars: number | undefined,
  part?: string,
  ts = "2026-06-02T10:00:00.000Z"
) =>
  event(
    "hook_run",
    {
      hook,
      event: "UserPromptSubmit",
      part: part ?? null,
      outputChars: contextChars === undefined ? undefined : contextChars + 1000,
      contextChars,
    },
    { session, ts }
  );

/** A run recorded before PAL kept the model's share of a hook's output. */
const oldRun = (
  hook: string,
  hookEvent: string,
  outputChars: number,
  runtime = "claude"
) =>
  event(
    "hook_run",
    { hook, event: hookEvent, part: null, outputChars },
    { session: "old", runtime, ts: "2026-06-02T10:00:00.000Z" }
  );

const injected = (session: string) =>
  event(
    "context_injected",
    { instructionsChars: 400, semiStaticChars: 200, dynamicChars: 100 },
    { session, ts: "2026-06-01T10:00:00.000Z" }
  );

describe("the context footprint", () => {
  test("averages each hook's output over the sessions measured, largest first", () => {
    const footprint = footprintOf(
      [
        hookRun("a", "UserPromptOrchestrator", 300),
        hookRun("a", "UserPromptOrchestrator", 100),
        hookRun("b", "UserPromptOrchestrator", 200),
        hookRun("b", "PostToolOrchestrator", 50, "ledger"),
      ],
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
  });

  test("a run without an event or session still counts, under its own labels", () => {
    const runs = [
      { ...hookRun(null, "SkillGuard", 10), event: null },
      { ...hookRun(null, "SkillGuard", 30), event: null },
      hookRun("", "SkillGuard", 20),
    ];

    expect(footprintOf(runs, []).rows).toEqual([
      {
        source: "unknown event hook SkillGuard",
        charsPerSession: 20,
        note: "1 runs, 20 chars each",
      },
      {
        source: "UserPromptSubmit hook SkillGuard",
        charsPerSession: 10,
        note: "0.5 runs, 20 chars each",
      },
    ]);
  });

  test("a hook that only steers the agent's program adds nothing", () => {
    const footprint = footprintOf([hookRun("a", "RtkWrap", 0)], []);

    expect(footprint.rows).toEqual([]);
    expect(footprint.leftOut).toEqual([]);
  });

  test("an older run counts where its whole output was context, and is left out where that is unknown", () => {
    const footprint = footprintOf(
      [
        oldRun("UserPromptOrchestrator", "UserPromptSubmit", 600),
        oldRun("RtkWrap", "PreToolUse", 130),
        oldRun("RtkWrap", "PreToolUse", 150),
        oldRun("RtkWrap", "PreToolUse", 0),
        oldRun("RtkWrap", "preToolUse", 3, "cursor"),
        oldRun("SecurityValidator", "PreToolUse", 311),
      ],
      []
    );

    expect(footprint.rows).toEqual([
      {
        source: "UserPromptSubmit hook UserPromptOrchestrator",
        charsPerSession: 600,
        note: "1 runs, 600 chars each",
      },
    ]);
    expect(footprint.leftOut).toEqual([
      { hook: "RtkWrap", runs: 3 },
      { hook: "SecurityValidator", runs: 1 },
    ]);
  });

  test("a hook's average is over the runs whose share is known", () => {
    const beforeTool = { event: "PreToolUse" };
    const footprint = footprintOf(
      [
        oldRun("SecurityValidator", "PreToolUse", 900),
        { ...hookRun("old", "SecurityValidator", 40), ...beforeTool },
        { ...hookRun("old", "SecurityValidator", 20), ...beforeTool },
      ],
      []
    );

    expect(footprint.rows).toEqual([
      {
        source: "PreToolUse hook SecurityValidator",
        charsPerSession: 60,
        note: "2 runs, 30 chars each",
      },
    ]);
  });

  test("a costly hook is not thinned out by sessions whose runs are left out", () => {
    const beforeTool = { event: "PreToolUse" };
    const old = Array.from({ length: 8 }, (_, i) => ({ session: `old-${i}` }));
    const footprint = footprintOf(
      [
        ...old.flatMap((session) => [
          { ...oldRun("Guard", "PreToolUse", 8109), ...session },
          { ...oldRun("Guard", "PreToolUse", 0), ...session },
        ]),
        ...[1, 2, 3].map(() => ({ ...hookRun("new", "Guard", 4000), ...beforeTool })),
        hookRun("without", "Other", 0),
      ],
      []
    );

    expect(footprint.hookSessions).toBe(10);
    expect(footprint.rows).toEqual([
      {
        source: "PreToolUse hook Guard",
        charsPerSession: 6000,
        note: "1.5 runs, 4000 chars each, measured in 2 of 10 sessions",
      },
    ]);
  });

  test("starts the hook window at the earliest measured run, whatever order it was read in", () => {
    const footprint = footprintOf(
      [
        hookRun("a", "X", 1, undefined, "2026-06-05T10:00:00.000Z"),
        hookRun("a", "X", 1, undefined, "2026-06-03T10:00:00.000Z"),
        hookRun("a", "X", 1, undefined, "2026-06-04T10:00:00.000Z"),
      ],
      []
    );

    expect(footprint.hookSince).toBe("2026-06-03");
  });

  test("skips runs logged before output was counted, silent hooks and LoadContext", () => {
    const footprint = footprintOf(
      [
        hookRun("old", "Old", undefined),
        hookRun("a", "Silent", 0),
        hookRun("b", "LoadContext", 5000),
      ],
      []
    );

    expect(footprint.rows).toEqual([]);
    expect(footprint.hookSessions).toBe(1);
  });

  test("sizes the session start and each listing, saying where each number comes from", () => {
    const footprint = footprintOf(
      [injected("s")],
      [
        {
          source: "Skill listing",
          listed: [{ name: "abc", description: "x".repeat(94) }],
          noun: "skills",
        },
        {
          source: "Subagent listing",
          listed: [{ name: "a", description: "b" }],
          noun: "subagents",
        },
        { source: "Empty listing", listed: [], noun: "skills" },
      ]
    );
    const startNote = "once per session, 1 sessions";

    expect(footprint.rows).toEqual([
      {
        source: "Instructions file (CLAUDE.md / AGENTS.md)",
        charsPerSession: 400,
        note: startNote,
      },
      {
        source: "Semi-static imports (opinions, steering)",
        charsPerSession: 200,
        note: startNote,
      },
      { source: "Skill listing", charsPerSession: 101, note: "1 skills, sized today" },
      {
        source: "Session-start reminder (progress, projects)",
        charsPerSession: 100,
        note: startNote,
      },
      {
        source: "Subagent listing",
        charsPerSession: 6,
        note: "1 subagents, sized today",
      },
    ]);
    expect(footprint.hookSince).toBeNull();
  });

  test("counts a reminder Claude Code cut as its preview, each start by itself", () => {
    const start = (id: string, runtime: string, dynamicChars: number) => ({
      ...injected(runtime),
      id,
      runtime,
      dynamicChars,
    });
    const reminder = (events: LoggedEvent[]) =>
      footprintOf(events, []).rows.find((row) => row.source.startsWith("Session-start"))
        ?.charsPerSession;

    expect(reminder([start("a", "claude", 15_000)])).toBe(2_000);
    expect(reminder([start("a", "claude", 6_000), start("b", "claude", 6_000)])).toBe(
      12_000
    );
    expect(reminder([start("a", "codex", 15_000)])).toBe(15_000);
  });
});

describe("the context-footprint silver table", () => {
  const run = (ts: string, outputChars: number, hook = "UserPromptOrchestrator") =>
    appendEvent(
      "hook_run",
      { hook, event: "UserPromptSubmit", outputChars },
      { ts, session: "s", runtime: "claude" }
    );

  test("sums each hook's runs per session and hour, the same however the reads fell", () => {
    run("2026-06-02T10:00:00.000Z", 100);
    contextFootprintSince(new Date("2026-06-01T00:00:00.000Z"));
    run("2026-06-02T10:59:59.000Z", 50);
    run("2026-06-02T11:00:00.000Z", 7);
    run("2026-06-02T10:30:00.000Z", 9000, "LoadContext");
    appendEvent(
      "hook_run",
      { hook: "Old" },
      { ts: "2026-06-02T10:30:00.000Z", session: "s" }
    );

    const rows = contextFootprintSince(new Date("2026-06-01T00:00:00.000Z"));
    forgetSilver("context-footprint");
    expect(contextFootprintSince(new Date("2026-06-01T00:00:00.000Z"))).toEqual(rows);
    expect(rows.map((r) => [r.ts, "runs" in r && r.runs, r.contextChars])).toEqual([
      ["2026-06-02T10:00:00.000Z", 2, 150],
      ["2026-06-02T11:00:00.000Z", 1, 7],
    ]);
  });

  test("builds a month again that version 3 stored, which held all a hook printed", () => {
    run("2026-06-02T10:00:00.000Z", 100);
    const [now] = contextFootprintSince(new Date("2026-06-01T00:00:00.000Z"));
    const { contextChars, leftOut: _, ...rest } = now as HookHour;
    forgetSilver("context-footprint");
    readSilver({
      ...contextFootprintTable,
      version: 3,
      fromMonth: () => [{ ...rest, outputChars: contextChars }] as unknown as HookHour[],
    });

    expect(contextFootprintSince(new Date("2026-06-01T00:00:00.000Z"))).toEqual([
      now as HookHour,
    ]);
  });

  test("keeps a session start's sizes and envelope only, the first copy of each", () => {
    const start = { ...injected("s"), id: "i", project: "pal", runtime: "claude" };
    const rows = contextFootprintTable.fromMonth([
      { ...start, words: 3 } as LoggedEvent,
      { ...start, dynamicChars: 999 },
      hookRun("s", "LoadContext", 5000),
      hookRun("s", "Old", undefined),
    ]);

    expect(rows as object[]).toEqual([
      {
        id: "i",
        ts: "2026-06-01T10:00:00.000Z",
        type: "context_injected",
        session: "s",
        machine: start.machine,
        instructionsChars: 400,
        semiStaticChars: 200,
        dynamicChars: 100,
      },
    ]);
  });

  test("keeps two hook hours apart when any of their parts differ", () => {
    const rows = contextFootprintTable.fromMonth([
      hookRun("s", "A", 1, "x"),
      hookRun("s", "A", 1, "y"),
      hookRun("s", "A", 1, "x"),
    ]);

    expect(rows.map((r) => [r.type, r.part, "runs" in r && r.runs])).toEqual([
      ["hook_run", "x", 2],
      ["hook_run", "y", 1],
    ]);
  });
});

describe("the context footprint as printed", () => {
  test("a row per source, a total and how the hook output was measured", () => {
    const footprint = {
      rows: [
        { source: "Skill listing", charsPerSession: 1000, note: "2 skills, sized today" },
      ],
      hookSessions: 3,
      hookSince: "2026-06-02",
      leftOut: [],
    };

    expect(footprintLines(footprint, 7)).toEqual([
      "\n  What PAL adds to an agent's context per session, last 7 days, largest first\n",
      "       chars   ~tokens  source",
      "       1,000       250  Skill listing  (2 skills, sized today)",
      "       1,000       250  Total",
      "",
      "  Hook output measured over 3 sessions since 2026-06-02: only the text the model reads.",
      "  ~tokens is chars / 4. The agent resends all of it on every later turn.",
    ]);
  });

  test("names the hooks whose older runs are left out, most runs first", () => {
    const lines = footprintLines(
      {
        rows: [],
        hookSessions: 3,
        hookSince: "2026-06-02",
        leftOut: [
          { hook: "RtkWrap", runs: 1200 },
          { hook: "StopOrchestrator", runs: 7 },
        ],
      },
      30
    );

    expect(lines.slice(-3)).toEqual([
      "  Hook output measured over 3 sessions since 2026-06-02: only the text the model reads.",
      "  Left out: older runs that do not say how much of their output that was (RtkWrap 1,200, StopOrchestrator 7).",
      "  ~tokens is chars / 4. The agent resends all of it on every later turn.",
    ]);
  });

  test("says when no hook output is measured yet", () => {
    const lines = footprintLines(
      { rows: [], hookSessions: 0, hookSince: null, leftOut: [] },
      30
    );

    expect(lines.at(-2)).toBe(
      "  Hook output is recorded from this version on; no hook runs measured yet."
    );
  });
});

function writeHome(path: string[], text: string) {
  mkdirSync(resolve(home, ...path.slice(0, -1)), { recursive: true });
  writeFileSync(resolve(home, ...path), text);
}

async function printed(args: string[] = []): Promise<string> {
  const log = spyOn(console, "log").mockImplementation(() => {});

  try {
    expect(await runCommand(contextCommand, args, ["pal", "cli", "context"])).toBe(0);

    return log.mock.calls.join("\n");
  } finally {
    log.mockRestore();
  }
}

const personalSubagentChars = (output: string) =>
  Number(
    /([\d,]+)\s+[\d,]+ {2}Subagent listing, personal/
      .exec(output)?.[1]
      .replaceAll(",", "")
  );

describe("pal cli context", () => {
  test("lists the indexed skills apart, PAL's from personal ones; a broken index lists none", async () => {
    expect(await printed()).not.toContain("Skill listing");

    writeHome(["cache", "skill-index.json"], "{not json");
    expect(await printed()).not.toContain("Skill listing");

    writeHome(
      ["cache", "skill-index.json"],
      JSON.stringify({
        skills: {
          mine: { name: "mine", description: "bb" },
          playwright: { name: "playwright", description: "c" },
        },
      })
    );
    const output = await printed();
    expect(output).toContain(
      "          10         3  Skill listing, personal  (1 skills, sized today)"
    );
    expect(output).toContain(
      "          15         4  Skill listing, PAL  (1 skills, sized today)"
    );
  });

  test("lists PAL's subagents apart from personal ones", async () => {
    const output = await printed();
    expect(output).toContain("Subagent listing, PAL");
    expect(output).not.toContain("Subagent listing, personal");
  });

  test("sizes a personal subagent by its frontmatter description, quoted or not", async () => {
    writeHome(
      ["agents", "quoted.md"],
      '---\nname: quoted\nnotes-description: wrong\ndescription:  "Quoted desc"  \n---\n'
    );
    writeHome(["agents", "plain.md"], "---\nname: plain\ndescription: Plain one\n---\n");
    writeHome(["agents", "bare.md"], "---\nname: bare\n---\n");
    writeHome(["agents", "notes.txt"], "description: not an agent");

    const quoted = "quoted".length + "Quoted desc".length + 4;
    const plain = "plain".length + "Plain one".length + 4;
    const bare = "bare".length + 4;
    expect(personalSubagentChars(await printed())).toBe(quoted + plain + bare);
  });

  test("--machine reads one machine; without it, a split names each machine", async () => {
    const ts = new Date(Date.now() - 86_400_000).toISOString();
    const injectedOn = (chars: number) => ({
      instructionsChars: chars,
      semiStaticChars: 0,
      dynamicChars: 0,
    });
    appendEvent("context_injected", injectedOn(100), { ts, session: "here" });
    const desk = [
      event("machine_named", { machineId: "m-desk", label: "desk", os: "linux" }, { ts }),
      event("context_injected", injectedOn(700), { ts, session: "there" }),
    ].map((e) => `${JSON.stringify({ ...e, machine: "m-desk" })}\n`);
    appendFileSync(
      resolve(storeLocation("events"), `${ts.slice(0, 7)}.jsonl`),
      desk.join("")
    );

    const all = await printed();
    expect(all).toContain("Per machine: session start and hook output");
    expect(all).toMatch(/ {9}700 +175 {2}desk\n/);

    const one = await printed(["--machine", "desk"]);
    expect(one).toContain("         700       175  Instructions file");
    expect(one).not.toContain("Per machine");
  });

  test("reads the last 30 days unless told otherwise", async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString();
    appendEvent(
      "context_injected",
      { instructionsChars: 400, semiStaticChars: 0, dynamicChars: 0 },
      { ts: tenDaysAgo, session: "s" }
    );

    const thirty = await printed();
    expect(thirty).toContain("last 30 days");
    expect(thirty).toContain("Instructions file");

    const seven = await printed(["--days", "7"]);
    expect(seven).toContain("last 7 days");
    expect(seven).not.toContain("Instructions file");
  });
});
