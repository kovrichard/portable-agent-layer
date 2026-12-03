import { beforeEach, describe, expect, test } from "bun:test";
import type { EventType } from "../src/bronze/event-fields";
import { appendEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { bugSignalsTable } from "../src/silver/bug-signals";
import { contextInjectionsTable } from "../src/silver/context-injections";
import { doctorRunsTable } from "../src/silver/doctor-runs";
import { machineNamesTable } from "../src/silver/machines";
import { palInferenceTable } from "../src/silver/pal-inference";
import { sessionStartsTable } from "../src/silver/session-starts";
import { forgetSilver, readSilver, type SilverTable } from "../src/silver/silver";
import { workDoneTable } from "../src/silver/work-done";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

interface Case {
  table: SilverTable<unknown, unknown>;
  type: EventType;
  fields: (n: number) => Record<string, unknown>;
}

const CASES: Case[] = [
  {
    table: machineNamesTable as SilverTable<unknown, unknown>,
    type: "machine_named",
    fields: (n) => ({ machineId: `m${n % 2}`, label: `name ${n}`, os: "linux" }),
  },
  {
    table: workDoneTable as SilverTable<unknown, unknown>,
    type: "commit",
    fields: () => ({}),
  },
  {
    table: palInferenceTable as SilverTable<unknown, unknown>,
    type: "inference_call",
    fields: (n) => ({ tier: "small", inputTokens: n }),
  },
  {
    table: doctorRunsTable as SilverTable<unknown, unknown>,
    type: "doctor_run",
    fields: (n) => ({ failing: [`c${n}`], warnings: [] }),
  },
  {
    table: bugSignalsTable as SilverTable<unknown, unknown>,
    type: "pal_bug_signal",
    fields: (n) => ({ trigger: "message", surface: `s${n}`, verdict: n % 2 === 0 }),
  },
  {
    table: sessionStartsTable as SilverTable<unknown, unknown>,
    type: "session_start",
    fields: () => ({}),
  },
  {
    table: contextInjectionsTable as SilverTable<unknown, unknown>,
    type: "context_injected",
    fields: (n) => ({
      instructionsChars: n,
      semiStaticChars: 2 * n,
      dynamicChars: 3 * n,
    }),
  },
];

const at = (n: number) => `2026-11-0${n}T10:00:00.000Z`;

describe("a silver table that merges what was appended", () => {
  for (const { table, type, fields } of CASES) {
    test(`${table.name}: read piece by piece, it holds what one build of the whole month holds`, () => {
      const log = (n: number, id = `e${n}`) =>
        appendEvent(type, fields(n), { ts: at(n), id, session: `s${n % 2}` });

      log(1);
      readSilver(table);
      log(2);
      log(1);
      readSilver(table);
      log(3);
      log(4, "e2");

      const pieces = readSilver(table);
      forgetSilver(table.name);
      expect(pieces).toEqual(readSilver(table));
      expect(pieces).not.toEqual([]);
    });
  }
});
