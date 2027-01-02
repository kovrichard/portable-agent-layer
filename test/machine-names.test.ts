import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { appendEvent } from "../src/bronze/events";
import {
  backfillMachineName,
  logMachineNamed,
  namedMachines,
} from "../src/bronze/machine-names";
import { eventsCommand } from "../src/cli/events";
import { identityCommand } from "../src/cli/identity";
import { silverCommand, windowLabel } from "../src/cli/silver";
import { silverDir } from "../src/silver/silver";
import { silverTableNamed } from "../src/silver/tables";

const eventsDir = () => storeLocation("events");

import { loadMachine, machinesDir, writeRegistryEntry } from "../src/core/machine";
import { knownMachines, machineNameAt, machineNameHistory } from "../src/silver/machines";
import { syncKindOf } from "../src/sync/scope";
import { collectEvents } from "../src/tools/lib/collectors";
import {
  collectMachineNames as recordMachineNames,
  unrecordedMachineNames,
} from "../src/tools/lib/collectors/machines";
import { runCommand } from "../src/tools/lib/command";
import { freshTestDir } from "./lib/test-home";

const MAC = "64847d80-5dc8-4856-b5d7-649016242193";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000000";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

function registryEntry(id: string, fields: string) {
  mkdirSync(machinesDir(), { recursive: true });
  writeFileSync(resolve(machinesDir(), `${id}.md`), `---\nid: "${id}"\n${fields}\n---\n`);
}

const named = (label: string, since: string, machineId = MAC, id?: string) =>
  logMachineNamed({ id: machineId, label, os: "darwin", since }, id);

describe("machine names in silver", () => {
  test("hold every name a machine had, oldest first, and its latest as current", () => {
    named("work-laptop", "2026-11-26T10:00:00.000Z");
    named("macbook", "2026-09-01T10:00:00.000Z");

    expect(machineNameHistory().map((n) => n.label)).toEqual(["macbook", "work-laptop"]);
    expect(knownMachines()).toEqual([
      expect.objectContaining({ machineId: MAC, label: "work-laptop", os: "darwin" }),
    ]);
  });

  test("count an event two machines both logged once", () => {
    named("macbook", "2026-09-01T10:00:00.000Z", MAC, "same-backfill");
    named("macbook", "2026-09-01T10:00:00.000Z", MAC, "same-backfill");

    expect(machineNameHistory()).toHaveLength(1);
  });

  test("skip an event that names no machine or no label", () => {
    appendEvent("machine_named", { label: "orphan" }, {});
    appendEvent("machine_named", { machineId: MAC }, {});
    appendEvent("machine_named", { machineId: MAC, label: 42 }, {});

    expect(machineNameHistory()).toEqual([]);
  });

  test("order names logged out of order within a month, and names given at one moment as logged", () => {
    named("later", "2026-09-20T10:00:00.000Z");
    named("earlier", "2026-09-01T10:00:00.000Z");
    named("first", "2026-09-25T10:00:00.000Z", MAC, "event-z");
    named("second", "2026-09-25T10:00:00.000Z", MAC, "event-a");

    expect(machineNameHistory().map((n) => n.label)).toEqual([
      "earlier",
      "later",
      "first",
      "second",
    ]);
  });

  test("read as they stood at a past moment", () => {
    named("macbook", "2026-09-01T10:00:00.000Z");
    named("work-laptop", "2026-11-26T10:00:00.000Z");

    expect(knownMachines(new Date("2026-10-01T00:00:00Z"))[0]?.label).toBe("macbook");
  });
});

describe("the name a machine had at a moment", () => {
  const names = () => machineNameHistory();

  test("is the last name given before it, or the first name before any", () => {
    named("macbook", "2026-09-01T10:00:00.000Z");
    named("work-laptop", "2026-11-26T10:00:00.000Z");

    expect(machineNameAt(names(), MAC, "2026-10-01T00:00:00Z")).toBe("macbook");
    expect(machineNameAt(names(), MAC, "2026-12-01T00:00:00Z")).toBe("work-laptop");
    expect(machineNameAt(names(), MAC, "2026-01-01T00:00:00Z")).toBe("macbook");
  });

  test("is the new name from the moment it was given, among three", () => {
    named("macbook", "2026-09-01T10:00:00.000Z");
    named("work-laptop", "2026-10-01T10:00:00.000Z");
    named("desk", "2026-11-26T10:00:00.000Z");

    expect(machineNameAt(names(), MAC, "2026-11-26T10:00:00.000Z")).toBe("desk");
    expect(machineNameAt(names(), MAC, "2026-12-01T00:00:00Z")).toBe("desk");
  });

  test("is never another machine's name", () => {
    named("macbook", "2026-09-01T10:00:00.000Z");
    named("pi", "2026-10-01T10:00:00.000Z", OTHER);

    expect(machineNameAt(names(), MAC, "2026-11-01T00:00:00Z")).toBe("macbook");
    expect(machineNameAt(names(), OTHER, "2026-09-15T00:00:00Z")).toBe("pi");
  });

  test("is the short id for a machine never named", () => {
    expect(machineNameAt(names(), MAC, "2026-10-01T00:00:00Z")).toBe("6484");
  });
});

describe("recording the names bronze lacks", () => {
  test("records this machine and every synced machine once", () => {
    const self = loadMachine();
    writeRegistryEntry({ id: MAC, label: "macbook", os: "darwin" });

    expect(
      unrecordedMachineNames()
        .map((m) => m.label)
        .sort()
    ).toEqual(["macbook", self.label].sort());
    expect(recordMachineNames()).toBe(2);
    expect(unrecordedMachineNames()).toEqual([]);
    expect(knownMachines().find((m) => m.machineId === self.id)?.since).toBe(
      self.createdAt
    );
  });

  test("dates a synced machine by its registry entry", () => {
    registryEntry(
      MAC,
      'label: "macbook"\nos: "darwin"\nupdated: "2026-09-01T10:00:00.000Z"'
    );
    recordMachineNames();

    expect(knownMachines().find((m) => m.machineId === MAC)).toEqual(
      expect.objectContaining({
        label: "macbook",
        os: "darwin",
        since: "2026-09-01T10:00:00.000Z",
      })
    );
  });

  test("a synced entry with no os or date reads as unknown os, dated from this machine's creation", () => {
    const self = loadMachine();
    registryEntry(MAC, 'label: "macbook"');
    recordMachineNames();

    expect(knownMachines().find((m) => m.machineId === MAC)).toEqual(
      expect.objectContaining({ os: "", since: self.createdAt })
    );
  });

  test("dates this machine by its registry entry when the entry carries its name", () => {
    const self = loadMachine();
    registryEntry(
      self.id,
      `label: "${self.label}"\nos: "${self.os}"\nupdated: "2020-01-01T00:00:00.000Z"`
    );
    recordMachineNames();

    expect(knownMachines()).toEqual([
      expect.objectContaining({ machineId: self.id, since: "2020-01-01T00:00:00.000Z" }),
    ]);
  });

  test("dates this machine from its creation when its entry names it otherwise", () => {
    const self = loadMachine();
    registryEntry(self.id, 'label: "an older name"\nupdated: "2020-01-01T00:00:00.000Z"');
    recordMachineNames();

    expect(knownMachines()).toEqual([
      expect.objectContaining({ label: self.label, since: self.createdAt }),
    ]);
  });

  test("a synced machine renamed since is recorded again under its new name", () => {
    writeRegistryEntry({ id: MAC, label: "macbook", os: "darwin" });
    recordMachineNames();
    writeRegistryEntry({ id: MAC, label: "work laptop", os: "darwin" });

    expect(unrecordedMachineNames().map((m) => m.label)).toEqual(["work laptop"]);
  });

  test("two machines backfilling the same entry log one event", () => {
    writeRegistryEntry({ id: MAC, label: "macbook", os: "darwin" });
    const [, mac] = namedMachines();
    if (mac) {
      backfillMachineName(mac);
      backfillMachineName(mac);
    }

    expect(machineNameHistory().filter((n) => n.machineId === MAC)).toHaveLength(1);
  });

  test("a collect records them, and the next collect records none", async () => {
    const first = await collectEvents();
    expect(first?.machines).toBe(1);
    expect((await collectEvents())?.machines).toBe(0);
  });
});

async function printed(command: Parameters<typeof runCommand>[0], args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});

  try {
    const code = await runCommand(command, args, ["pal", "cli"]);

    return { code, out: log.mock.calls.join("\n") };
  } finally {
    log.mockRestore();
  }
}

describe("pal cli machine", () => {
  test("a rename is recorded in bronze at once; the same name again is not", async () => {
    await printed(identityCommand("machine"), ["label", "linux", "box"]);
    expect(machineNameHistory().map((n) => n.label)).toEqual(["linux box"]);

    await printed(identityCommand("machine"), ["label", "linux", "box"]);
    await printed(identityCommand("machine"), ["label", "desk"]);
    expect(machineNameHistory().map((n) => n.label)).toEqual(["linux box", "desk"]);
  });

  test("takes a name as long as an event can hold, and refuses a longer one", async () => {
    const errors = spyOn(console, "error").mockImplementation(() => {});
    const longest = "x".repeat(64);
    expect((await printed(identityCommand("machine"), ["label", longest])).code).toBe(0);

    const { code } = await printed(identityCommand("machine"), ["label", `${longest}y`]);
    expect(code).not.toBe(0);
    expect(errors.mock.calls.join("\n")).toContain(
      "a machine name is at most 64 characters"
    );
    expect(machineNameHistory().map((n) => n.label)).toEqual([longest]);
    errors.mockRestore();
  });

  test("lists every machine under its current name, marking only this one", async () => {
    expect((await printed(identityCommand("machine"), ["list"])).out).toBe(
      "No machine names recorded yet."
    );

    const self = loadMachine();
    recordMachineNames();
    named("macbook", "2026-09-01T10:00:00.000Z");
    logMachineNamed({
      id: OTHER,
      label: "pi",
      os: "",
      since: "2026-10-02T10:00:00.000Z",
    });
    const lines = (await printed(identityCommand("machine"), ["list"])).out.split("\n");

    expect(lines).toEqual([
      "macbook (6484) — darwin, named 2026-09-01",
      "pi (aaaa) — unknown os, named 2026-10-02",
      `${self.label} (${self.id.slice(0, 4)}) — ${self.os}, named ${self.createdAt.slice(0, 10)}  (this machine)`,
    ]);
  });

  test("an actor has no list", async () => {
    const { code } = await printed(identityCommand("actor"), ["list"]);

    expect(code).not.toBe(0);
  });
});

describe("pal cli silver", () => {
  test("lists each table with the window it reads", async () => {
    expect((await printed(silverCommand, [])).out).toBe(
      [
        "advice-texts — The text of every advice the advisor gave, by its advisor_call id (all of bronze)",
        "advisor-events — Every advisor call and the user's rating of it (all of bronze)",
        "answer-labels — What the user meant by each answer in their own words: agreed, picked another option, rejected all, asked back, a new direction or unrelated (all of bronze)",
        "bug-signals — Every shadow signal that PAL itself may be broken, without its message (all of bronze)",
        "calibration-labels — Every calibration answer the user gave or undid (all of bronze)",
        "compaction-near — Every time the shadow rule judged a compaction close, with the window it used (all of bronze)",
        "compactions — When each session's context was compacted, what triggered it and how full it was (all of bronze)",
        "context-footprint — What each session start injected, and each hook's runs and the characters of them the model read, per session and hour (all of bronze)",
        "context-injections — The context PAL injected into each session, in characters per tier (all of bronze)",
        "deadline-runs — Each step of a time box or unattended run, with the minutes left at it (all of bronze)",
        "doctor-runs — Every doctor run, with the checks that failed or warned (all of bronze)",
        "feedback — Each message the user sent past a question of the feedback row, and what became of the question (all of bronze)",
        "forgotten — Every event the user told PAL to forget, or to count again (all of bronze)",
        "heartbeats — Every telemetry heartbeat, sent or skipped, with what it carried (all of bronze)",
        "helper-jobs — The job of each recorded helper and of each subagent call, by event id: how the two are matched (all of bronze)",
        "helper-runs — Progress tree: every helper recorded on a piece of work, every subagent call with its tokens, and every event forgotten (all of bronze)",
        "honeytoken-hits — Every use of a stolen decoy that dyepack reported (all of bronze)",
        "honeytoken-trail — Every decoy planted or removed, and every tool call that touched one (all of bronze)",
        "judge-calls — Every System One judgment, with the session that asked for it (all of bronze)",
        "machine-names — Every name each synced machine has had, oldest first (all of bronze)",
        "model-call-rows — The last 30 days of model calls, one row each, with session, folder, model, tokens and cost (last 30 days)",
        "model-calls — Every agent's model calls per hour, machine, model, folder, session and billing, duplicates removed (all of bronze)",
        "pal-inference — PAL's own inference and System One calls, with only what usage reads (all of bronze)",
        "power-uses — Every shell command that pushed, merged, released or deleted something git or PAL cannot bring back (all of bronze)",
        "project-activity — The user's own turns and commits that landed in a project, and each minute their model calls did (all of bronze)",
        "project-changes — Every project bound, unbound or changed, and on which machine (all of bronze)",
        "question-answers — Every multiple-choice question the agent asked, its options in order, the recommended one and what the user picked (all of bronze)",
        "question-calls — Each multiple-choice question call's session, project, agent, machine, how long the user took and how it ended (all of bronze)",
        "replies — The turn, session and project of each reply, and whether it ended with the closing line (all of bronze)",
        "reverts — Every commit that undoes others, with the commits it undoes (all of bronze)",
        "rule-drafts — Each time PAL looked for a rule in one kind of correction, each reply that passed a draft on, and what became of the drafts (all of bronze)",
        "run-activity — The last 30 days of turns, replies, tool calls, edits, commits and compactions, with session, machine and folder (last 30 days)",
        "session-starts — When each session started, and how (all of bronze)",
        "setting-keys — When each setting was changed (all of bronze)",
        "setting-values — What each setting was changed to, by its setting event id (all of bronze)",
        "share-candidates — Every ticket, decision and project event with its project: what team share rules choose from (all of bronze)",
        "share-texts — The text of every ticket, decision and project event: what team share rules scan for credentials (all of bronze)",
        "skill-checks — Every skill use PAL looked at afterwards: what code counted and what a model said, without the texts (all of bronze)",
        "skill-hints — Every skill hint the prompt matcher showed, with the triggers that matched (all of bronze)",
        "skill-uses — Every skill the agent loaded with its Skill tool, and every slash command the user typed (all of bronze)",
        "syncs — When each sync that changed anything ran (all of bronze)",
        "team-events — Every team event this machine holds, per team, without the ones their authors retracted (all of bronze)",
        "team-share — Each time this person turned publishing to a team on or off, or backfilled it (all of bronze)",
        "team-skill-decisions — Each member's own say over team skills: on or off, versions approved, versions pinned, and the change judge's verdicts (all of bronze)",
        "team-syncs — Each team sync and repair: what it uploaded, took in, refused and found missing (last 30 days)",
        "team-sync-texts — The items each team sync refused and found missing, by event id (last 30 days)",
        "turn-costs — Every user message with the model calls its session made and the tools it ran until the next one (all of bronze)",
        "turns — Every message the user sent, measured, without its text (all of bronze)",
        "unasked-work — What each reply lists as done without being asked, with the commits it names (all of bronze)",
        "work-done — Every commit and every commitment kept (all of bronze)",
        "wrapped-events — What Wrapped reads: the events it looks inside, slimmed, and one row per machine, session, project and quarter hour for model calls, tool calls and the rest (all of bronze)",
      ].join("\n")
    );
  });

  test("names a window of days by its length", () => {
    expect(windowLabel({ days: 30 })).toBe("last 30 days");
    expect(windowLabel("all")).toBe("all of bronze");
  });

  test("a rebuild replaces what the table kept with what bronze holds", async () => {
    named("macbook", "2026-09-01T10:00:00.000Z");
    const bronze = statSync(resolve(eventsDir(), "2026-09.jsonl"));
    const kept = resolve(silverDir(), "machine-names", "2026-09.json");
    mkdirSync(dirname(kept), { recursive: true });
    const stale = { version: 1, size: bronze.size, mtimeMs: bronze.mtimeMs, part: [] };
    writeFileSync(kept, JSON.stringify(stale));
    expect(knownMachines()).toEqual([]);

    expect((await printed(silverCommand, ["rebuild"])).out).toBe(
      [
        "advice-texts",
        "advisor-events",
        "answer-labels",
        "bug-signals",
        "calibration-labels",
        "compaction-near",
        "compactions",
        "context-footprint",
        "context-injections",
        "deadline-runs",
        "doctor-runs",
        "feedback",
        "forgotten",
        "heartbeats",
        "helper-jobs",
        "helper-runs",
        "honeytoken-hits",
        "honeytoken-trail",
        "judge-calls",
        "machine-names",
        "model-call-rows",
        "model-calls",
        "pal-inference",
        "power-uses",
        "project-activity",
        "project-changes",
        "question-answers",
        "question-calls",
        "replies",
        "reverts",
        "rule-drafts",
        "run-activity",
        "session-starts",
        "setting-keys",
        "setting-values",
        "share-candidates",
        "share-texts",
        "skill-checks",
        "skill-hints",
        "skill-uses",
        "syncs",
        "team-events",
        "team-share",
        "team-skill-decisions",
        "team-syncs",
        "team-sync-texts",
        "turn-costs",
        "turns",
        "unasked-work",
        "work-done",
        "wrapped-events",
      ]
        .map((table) => `Rebuilt ${table} from bronze`)
        .join("\n")
    );
    expect(existsSync(kept)).toBe(true);
    expect(knownMachines()[0]?.label).toBe("macbook");
    expect((await printed(silverCommand, ["rebuild", "machine-names"])).code).toBe(0);
  });

  function keepStale(table: string, month: string, part: unknown) {
    const bronze = statSync(resolve(eventsDir(), `${month}.jsonl`));
    const kept = resolve(silverDir(), table, `${month}.json`);
    mkdirSync(dirname(kept), { recursive: true });
    writeFileSync(
      kept,
      JSON.stringify({
        version: silverTableNamed(table)?.version,
        size: bronze.size,
        mtimeMs: bronze.mtimeMs,
        part,
      })
    );
  }

  test("a verify names every table and month that differs from bronze, and fails", async () => {
    named("macbook", "2026-09-01T10:00:00.000Z");
    named("laptop", "2026-10-01T10:00:00.000Z");
    keepStale("machine-names", "2026-09", []);
    keepStale("machine-names", "2026-10", []);
    keepStale("compactions", "2026-09", [{ session: "never-compacted" }]);

    const { out, code } = await printed(silverCommand, [
      "verify",
      "compactions",
      "machine-names",
    ]);

    expect(out).toBe(
      [
        "compactions: 2026-09 differ from a build from bronze",
        "machine-names: 2026-09, 2026-10 differ from a build from bronze",
        "Build them again with: pal cli silver rebuild compactions machine-names",
      ].join("\n")
    );
    expect(code).toBe(1);
  });

  test("a verify of tables that match bronze says so and passes", async () => {
    named("macbook", "2026-09-01T10:00:00.000Z");

    const { out, code } = await printed(silverCommand, ["verify"]);

    expect(out.split("\n")).toContain("machine-names: matches bronze in every month (1)");
    expect(out).not.toContain("Build them again");
    expect(code).toBe(0);
  });

  test("refuses a table it does not know, naming it", async () => {
    const errors = spyOn(console, "error").mockImplementation(() => {});
    expect((await printed(silverCommand, ["rebuild", "nope"])).code).not.toBe(0);
    expect(errors.mock.calls.join("\n")).toContain("no silver table is named nope");
    errors.mockRestore();
  });
});

describe("pal cli events collect", () => {
  test("brings silver up to date once bronze has the new events", async () => {
    await runCommand(eventsCommand, ["collect"], ["pal", "cli", "events"]);

    expect(existsSync(resolve(silverDir(), "machine-names"))).toBe(true);
  });
});

describe("silver files", () => {
  test("never leave the machine", () => {
    expect(syncKindOf("records/silver/machine-names/2026-09.json")).toBeNull();
  });
});
