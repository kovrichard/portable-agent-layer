import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { appendEvent } from "../src/bronze/events";
import { logMachineNamed } from "../src/bronze/machine-names";
import { createStyle } from "../src/cli/ui/style";
import { usageCommand } from "../src/cli/usage";
import { renderUsage } from "../src/cli/usage-render";
import { loadMachine } from "../src/core/machine";
import { reload } from "../src/core/settings";
import { type ModelCallHour, modelCallHours } from "../src/silver/model-calls";
import { runCommand } from "../src/tools/lib/command";
import { projectResolver } from "../src/tools/lib/project-resolver";
import { costOfHour, usageByAgent, usageByMachine } from "../src/tools/lib/silver-usage";
import { usageLines } from "../src/tools/lib/token-report";
import * as tokenCost from "../src/tools/token-cost";
import { collectUsage } from "../src/tools/token-cost";

const tty = createStyle({ rich: true, color: "none", unicode: true, width: 80 });

import { freshTestDir } from "./lib/test-home";

const MAC = "64847d80-5dc8-4856-b5d7-649016242193";
const NOW = new Date("2026-11-20T12:00:00.000Z");
const resolveNone = projectResolver([], {});

let home: string;

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  process.env.PATH = home;
  mkdirSync(resolve(home, "memory"), { recursive: true });
  reload();
});

interface Call {
  ts?: string;
  runtime?: "claude" | "codex" | "opencode" | "copilot";
  model?: string;
  input?: number;
  output?: number;
  cacheRead?: number;
  costUsd?: number;
  machine?: string;
  project?: string | null;
  cwd?: string;
  session?: string;
}

function call(c: Call = {}): void {
  appendEvent(
    "model_call",
    {
      model: c.model ?? "claude-opus-5",
      inputTokens: c.input ?? 1_000_000,
      outputTokens: c.output ?? 0,
      cacheRead: c.cacheRead ?? 0,
      ...(c.costUsd !== undefined && { costUsd: c.costUsd }),
    },
    {
      ts: c.ts ?? "2026-11-20T10:15:00.000Z",
      runtime: c.runtime ?? "claude",
      session: c.session ?? "s1",
      project: c.project === undefined ? "pal" : c.project,
      cwd: c.cwd ?? "/work/pal",
      attribution: c.machine ? { machine: c.machine } : undefined,
    }
  );
}

describe("the model-calls silver table", () => {
  test("adds up the calls of one hour on one machine, agent, model and folder", () => {
    call({ ts: "2026-11-20T10:05:00.000Z", input: 1, output: 2 });
    call({ ts: "2026-11-20T10:55:00.000Z", input: 10, output: 20 });
    call({ ts: "2026-11-20T11:05:00.000Z", input: 100 });

    const [ten, eleven] = modelCallHours();
    expect(ten).toEqual(
      expect.objectContaining({
        hour: "2026-11-20T10",
        runtime: "claude",
        model: "claude-opus-5",
        project: "pal",
        cwd: "/work/pal",
        calls: 2,
        recordedCost: null,
      })
    );
    expect(ten?.tokens).toEqual({
      input: 11,
      output: 22,
      cacheWrite5m: 0,
      cacheWrite1h: 0,
      cacheRead: 0,
    });
    expect(eleven?.calls).toBe(1);
  });

  test("counts a Claude Code call a forked session copied once", () => {
    call({ session: "original", input: 5 });
    call({ session: "fork", input: 5 });
    call({ session: "fork", input: 6 });

    expect(modelCallHours().reduce((n, h) => n + h.calls, 0)).toBe(2);
  });

  test("keeps two calls of another agent with the same numbers apart", () => {
    call({ runtime: "codex", model: "gpt-5", input: 5 });
    call({ runtime: "codex", model: "gpt-5", input: 5 });

    expect(modelCallHours()[0]?.calls).toBe(2);
  });

  test("keeps calls with a recorded cost apart from those without, summing the cost", () => {
    call({ runtime: "opencode", model: "kimi", costUsd: 0.25 });
    call({ runtime: "opencode", model: "kimi", costUsd: 0.5 });
    call({ runtime: "opencode", model: "kimi" });

    const costs = modelCallHours().map((h) => [h.calls, h.recordedCost]);
    expect(costs).toEqual([
      [2, 0.75],
      [1, null],
    ]);
  });

  test("files a call with no machine, agent, model, folder or text project under what it lacks", () => {
    const events = storeLocation("events");
    mkdirSync(events, { recursive: true });
    const bare = {
      id: "bare",
      ts: "2026-11-20T10:00:00.000Z",
      type: "model_call",
      project: 7,
    };
    writeFileSync(resolve(events, "2026-11.jsonl"), `${JSON.stringify(bare)}\n`);

    expect(modelCallHours()[0]).toEqual(
      expect.objectContaining({
        machine: "",
        runtime: "unknown",
        model: "unknown",
        project: null,
        cwd: "",
      })
    );
  });

  test("files a copied Claude Code call under the session that logged it first", () => {
    call({ session: "original", cwd: "/work/pal" });
    call({ session: "fork", cwd: "/work/fork" });

    expect(modelCallHours().map((h) => h.cwd)).toEqual(["/work/pal"]);
  });

  test("keeps PAL's own inference apart, and counts the calls that reported no tokens", () => {
    const at = {
      ts: "2026-11-20T10:00:00.000Z",
      session: "s",
      runtime: "codex",
    } as const;
    appendEvent("model_call", { model: "m", entrypoint: "sdk-cli", inputTokens: 5 }, at);
    appendEvent("model_call", { model: "m", entrypoint: "cli", cacheRead: 0 }, at);
    appendEvent("model_call", { model: "m", entrypoint: "cli", thinkingTokens: 3 }, at);
    appendEvent("model_call", { model: "m" }, at);

    expect(modelCallHours().map((h) => [h.entrypoint, h.calls, h.untokenized])).toEqual([
      ["sdk-cli", 1, 0],
      ["cli", 2, 1],
      [null, 1, 1],
    ]);
  });
});

const hourOf = (over: Partial<ModelCallHour>): ModelCallHour => ({
  hour: "2026-11-20T10",
  machine: "m",
  runtime: "claude",
  model: "claude-opus-5",
  project: "pal",
  cwd: "/work/pal",
  session: "s1",
  billing: "subscription",
  plan: null,
  extraUsage: false,
  entrypoint: null,
  tokens: { input: 1_000_000, output: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0 },
  calls: 1,
  untokenized: 0,
  recordedCost: null,
  ...over,
});

describe("the cost of an hour of calls", () => {
  test("is Claude Code's at its rates, opencode's as recorded, and nobody else's", () => {
    expect(costOfHour(hourOf({}))).toBeGreaterThan(0);
    expect(costOfHour(hourOf({ runtime: "opencode", recordedCost: 0.4 }))).toBe(0.4);
    expect(costOfHour(hourOf({ runtime: "opencode" }))).toBeNull();
    expect(costOfHour(hourOf({ runtime: "codex" }))).toBeNull();
  });
});

describe("usage per agent from silver", () => {
  test("one report per agent, in the registry's order, labelled for people", () => {
    const hours = [
      hourOf({ runtime: "copilot" }),
      hourOf({ runtime: "mystery" }),
      hourOf({ runtime: "claude" }),
      hourOf({ runtime: "aardvark" }),
    ];

    expect(usageByAgent(hours, NOW, resolveNone).map((r) => r.label)).toEqual([
      "Claude Code",
      "Copilot",
      "aardvark",
      "mystery",
    ]);
  });

  test("counts each hour's calls into the windows it falls in", () => {
    const hours = [
      hourOf({ hour: "2026-11-20T10", calls: 3 }),
      hourOf({ hour: "2026-11-15T10", calls: 4 }),
      hourOf({ hour: "2026-10-01T10", calls: 5 }),
    ];
    const [claude] = usageByAgent(hours, NOW, resolveNone);

    expect(claude?.usage.buckets.today.calls).toBe(3);
    expect(claude?.usage.buckets.week.calls).toBe(7);
    expect(claude?.usage.buckets.total.calls).toBe(12);
  });

  test("names the project the event recorded, else the one its folder resolves to", () => {
    const hours = [hourOf({ project: "pal" }), hourOf({ project: null, cwd: "" })];
    const [claude] = usageByAgent(hours, NOW, resolveNone);

    expect(Object.keys(claude?.usage.byProject ?? {}).sort()).toEqual([
      "(unknown)",
      "pal",
    ]);
  });

  test("keeps only the project and the machine asked for", () => {
    const hours = [
      hourOf({ project: "portable-agent-layer", machine: "a" }),
      hourOf({ project: "widgets", machine: "a" }),
      hourOf({ project: "widgets", machine: "b" }),
    ];

    const [byProject] = usageByAgent(hours, NOW, resolveNone, { project: "idge" });
    expect(byProject?.usage.buckets.total.calls).toBe(2);

    const [both] = usageByAgent(hours, NOW, resolveNone, {
      project: "idge",
      machine: "b",
    });
    expect(both?.usage.buckets.total.calls).toBe(1);
  });
});

describe("usage per machine from silver", () => {
  test("one report per machine with every agent on it, by name", () => {
    const hours = [
      hourOf({ machine: "b", runtime: "claude" }),
      hourOf({ machine: "b", runtime: "codex" }),
      hourOf({ machine: "a" }),
    ];
    const names: Record<string, string> = { a: "alpha", b: "zeta" };
    const reports = usageByMachine(hours, NOW, resolveNone, (id) => names[id] ?? id);

    expect(reports.map((r) => [r.label, r.usage.buckets.total.calls])).toEqual([
      ["alpha", 1],
      ["zeta", 2],
    ]);
  });
});

async function printedUsage(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const errors = spyOn(console, "error").mockImplementation(() => {});

  try {
    const code = await runCommand(usageCommand, args, ["pal", "cli", "usage"]);

    return {
      code,
      out: log.mock.calls.join("\n"),
      err: errors.mock.calls.join("\n"),
    };
  } finally {
    log.mockRestore();
    errors.mockRestore();
  }
}

describe("pal cli usage", () => {
  test("splits the calls by machine when more than one made any", async () => {
    const self = loadMachine();
    logMachineNamed({
      id: MAC,
      label: "macbook",
      os: "darwin",
      since: "2026-01-01T00:00:00.000Z",
    });
    call({ input: 1 });
    call({ input: 2, machine: MAC });

    const { out } = await printedUsage([]);
    expect(out).toContain("By Machine");
    expect(out).toContain("macbook");
    expect(out).toContain(self.id.slice(0, 4));
  });

  test("with --machine, counts only that machine's calls, by name or short id", async () => {
    logMachineNamed({
      id: MAC,
      label: "MacBook",
      os: "darwin",
      since: "2026-01-01T00:00:00.000Z",
    });
    call({ input: 1 });
    call({ input: 2, machine: MAC });

    const byName = collectUsage(undefined, "macbook");
    expect(byName.agents[0]?.usage.buckets.total.input).toBe(2);
    expect(collectUsage(undefined, "6484").agents[0]?.usage.buckets.total.input).toBe(2);
    expect((await printedUsage(["--machine", "macbook"])).out).not.toContain(
      "By Machine"
    );
  });

  test("refuses a machine it does not know, naming the ones it does", async () => {
    const { code, err } = await printedUsage(["--machine", "nope"]);
    expect(code).not.toBe(0);
    expect(err).toContain("no machine is named nope (known: none recorded yet)");

    logMachineNamed({
      id: MAC,
      label: "macbook",
      os: "darwin",
      since: "2026-01-01T00:00:00.000Z",
    });
    expect(() => collectUsage(undefined, "nope")).toThrow("(known: macbook)");
  });

  test("a failure other than an unknown machine is not turned into a usage error", async () => {
    const broken = spyOn(tokenCost, "collectUsage").mockImplementation(() => {
      throw new Error("disk on fire");
    });

    try {
      await expect(printedUsage([])).rejects.toThrow("disk on fire");
    } finally {
      broken.mockRestore();
    }
  });
});

describe("the usage report", () => {
  const machine = (label: string, calls: number) => {
    const [report] = usageByAgent([hourOf({ calls })], NOW, resolveNone);

    return { label, usage: report?.usage ?? collectUsage().agents[0]?.usage };
  };

  test("prints a machine section, plain and rich, only for two machines or more", () => {
    const data = {
      ...collectUsage(),
      machines: [machine("alpha", 1), machine("beta", 2)],
    };
    expect(usageLines(data).join("\n")).toContain("By Machine");
    expect(renderUsage(tty, data).join("\n")).toContain("By machine");

    const single = { ...data, machines: [machine("alpha", 1)] };
    expect(usageLines(single).join("\n")).not.toContain("By Machine");
    expect(renderUsage(tty, single).join("\n")).not.toContain("By machine");
  });
});
