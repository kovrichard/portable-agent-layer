import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { appendEvent, type LoggedEvent } from "../src/bronze/events";
import { costCommand } from "../src/cli/cost";
import { modelCallsTable } from "../src/silver/model-calls";
import { runCommand } from "../src/tools/lib/command";
import { machineMix, modelMix as modelMixOf, palSpend } from "../src/tools/lib/cost/mix";
import { shareLines } from "../src/tools/lib/cost/render";
import { silverOf } from "./lib/silver-of";
import { budapestHome, event } from "./lib/wrapped-events";

const modelMix = (events: LoggedEvent[]) => modelMixOf(silverOf(modelCallsTable, events));

beforeEach(() => {
  budapestHome(import.meta.file);
});

const call = (model: unknown, costUsd: number | null) =>
  event("model_call", costUsd === null ? { model } : { model, costUsd }, {
    runtime: costUsd === null ? "copilot" : "opencode",
  });

const spawn = (caller: unknown, costUsd: unknown) =>
  event("inference_call", { caller, costUsd, model: "m" }, { runtime: "opencode" });

describe("model mix", () => {
  test("costliest first, then most called, then by name; unpriced calls counted apart", () => {
    expect(
      modelMix([
        call("cheap", 1),
        call("busy", 1),
        call("busy", 0),
        call("dear", 3),
        call("dear", null),
        call("also-cheap", 1),
        call(undefined, null),
        event("inference_call", { model: "spawned", costUsd: 9 }),
      ])
    ).toEqual([
      { label: "dear", calls: 2, cost: 3, unpriced: 1 },
      { label: "busy", calls: 2, cost: 1, unpriced: 0 },
      { label: "also-cheap", calls: 1, cost: 1, unpriced: 0 },
      { label: "cheap", calls: 1, cost: 1, unpriced: 0 },
      { label: "unknown model", calls: 1, cost: 0, unpriced: 1 },
    ]);
  });
});

describe("PAL's own spend", () => {
  test("counts only PAL's spawns, priced by the cost they recorded", () => {
    expect(
      palSpend([
        spawn("rating", 0.5),
        spawn("rating", undefined),
        spawn(undefined, 0.25),
        call("dear", 3),
      ])
    ).toEqual([
      { label: "rating", calls: 2, cost: 0.5, unpriced: 1 },
      { label: "unknown caller", calls: 1, cost: 0.25, unpriced: 0 },
    ]);
  });
});

describe("shares as printed", () => {
  test("an all-unpriced share is unknown, not free", () => {
    expect(
      shareLines("Model mix", [
        { label: "dear", calls: 1200, cost: 3, unpriced: 2 },
        { label: "busy", calls: 1, cost: 1, unpriced: 0 },
        { label: "dark", calls: 2, cost: 0, unpriced: 2 },
      ])
    ).toEqual([
      "\n  Model mix\n",
      "         $3.00  dear  1,200 calls, 2 unpriced",
      "         $1.00  busy  1 call",
      "       unknown  dark  2 calls",
    ]);
    expect(shareLines("Model mix", [])).toEqual(["\n  Model mix\n", "    unknown"]);
  });
});

describe("machine mix", () => {
  test("each machine by the name it goes by, costliest first", () => {
    const hours = silverOf(modelCallsTable, [
      { ...call("a", 1), machine: "m-laptop" },
      { ...call("a", 2), machine: "m-desk" },
      { ...call("b", 2), machine: "m-desk" },
    ]);
    const names: Record<string, string> = { "m-laptop": "laptop", "m-desk": "desk" };

    expect(machineMix(hours, (id) => names[id] ?? id)).toEqual([
      { label: "desk", calls: 2, cost: 4, unpriced: 0 },
      { label: "laptop", calls: 1, cost: 1, unpriced: 0 },
    ]);
  });
});

/** Lines another machine wrote, as sync appends them. */
function syncedFrom(machine: string, ...events: LoggedEvent[]): void {
  const lines = events.map((e) => `${JSON.stringify({ ...e, machine })}\n`).join("");
  appendFileSync(
    resolve(storeLocation("events"), `${events[0]?.ts.slice(0, 7)}.jsonl`),
    lines
  );
}

async function printedCost(args: string[]): Promise<{ code: number; text: string }> {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});

  try {
    const code = await runCommand(costCommand, args, ["pal", "cli", "cost"]);

    return { code, text: log.mock.calls.join("\n") };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

describe("pal cli cost --machine", () => {
  const ts = new Date().toISOString();

  beforeEach(() => {
    appendEvent(
      "model_call",
      { model: "here-model", costUsd: 1 },
      { runtime: "opencode" }
    );
    syncedFrom(
      "m-desk",
      event("machine_named", { machineId: "m-desk", label: "desk", os: "linux" }, { ts }),
      event(
        "model_call",
        { model: "desk-model", costUsd: 3 },
        { ts, runtime: "opencode" }
      )
    );
  });

  test("counts only that machine, and still splits the cost by every machine", async () => {
    const { code, text } = await printedCost(["--machine", "desk"]);

    expect(code).toBe(0);
    expect(text).toContain("Model mix\n\n         $3.00  desk-model  1 call");
    expect(text).not.toContain("here-model  1 call");
    expect(text).toContain("Cost by machine\n\n         $3.00  desk  1 call");
    expect(text).toContain("Efficiency covers every machine");
  });

  test("without it, counts every machine and gives efficiency", async () => {
    const { text } = await printedCost([]);

    expect(text).toContain("here-model  1 call");
    expect(text).toContain("desk-model  1 call");
    expect(text).not.toContain("Efficiency covers every machine");
  });

  test("a machine silver does not know is a usage error naming the known ones", async () => {
    const error = spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(
        await runCommand(costCommand, ["--machine", "nope"], ["pal", "cli", "cost"])
      ).not.toBe(0);
      expect(error.mock.calls.join("\n")).toContain(
        "no machine is named nope (known: desk"
      );
    } finally {
      error.mockRestore();
    }
  });
});

describe("pal cli cost", () => {
  test("prints the model mix and PAL's own spend", async () => {
    appendEvent("model_call", { model: "dear", costUsd: 2 }, { runtime: "opencode" });
    appendEvent(
      "inference_call",
      { caller: "rating", costUsd: 0.5 },
      { runtime: "claude" }
    );
    const log = spyOn(console, "log").mockImplementation(() => {});

    try {
      expect(await runCommand(costCommand, [], ["pal", "cli", "cost"])).toBe(0);
      const text = log.mock.calls.join("\n");
      expect(text).toContain("Model mix\n\n         $2.00  dear  1 call");
      expect(text).toContain("already in the totals\n\n       $0.5000  rating  1 call");
    } finally {
      log.mockRestore();
    }
  });
});
