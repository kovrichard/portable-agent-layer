import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import { logMachineNamed } from "../src/bronze/machine-names";
import { identityCommand } from "../src/cli/identity";
import { silverCommand } from "../src/cli/silver";
import { readRegistryEntries } from "../src/core/identity-store";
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

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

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

    expect(machineNameHistory()).toEqual([]);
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
    writeRegistryEntry({ id: MAC, label: "macbook", os: "darwin" });
    recordMachineNames();

    const mac = knownMachines().find((m) => m.machineId === MAC);
    expect(mac?.since.slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
  });

  test("dates this machine by its registry entry when the entry carries its name", () => {
    const self = loadMachine();
    writeRegistryEntry({ id: self.id, label: self.label, os: self.os });
    const entry = readRegistryEntries(machinesDir()).find((e) => e.id === self.id);
    recordMachineNames();

    const mine = knownMachines().find((m) => m.machineId === self.id);
    expect(mine?.since).toBe(String(entry?.updated));
  });

  test("dates this machine from its creation when its entry names it otherwise", () => {
    const self = loadMachine();
    writeRegistryEntry({ id: self.id, label: "an older name", os: self.os });
    recordMachineNames();

    const mine = knownMachines().find((m) => m.machineId === self.id);
    expect(mine).toEqual(
      expect.objectContaining({ label: self.label, since: self.createdAt })
    );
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
  test("a rename is recorded in bronze; the same name again is not", async () => {
    await printed(identityCommand("machine"), ["label", "linux", "box"]);
    await printed(identityCommand("machine"), ["label", "linux", "box"]);

    expect(machineNameHistory().map((n) => n.label)).toEqual(["linux box"]);
  });

  test("refuses a name longer than an event can hold", async () => {
    const { code } = await printed(identityCommand("machine"), ["label", "x".repeat(65)]);

    expect(code).not.toBe(0);
    expect(machineNameHistory()).toEqual([]);
  });

  test("lists every machine under its current name, marking this one", async () => {
    expect((await printed(identityCommand("machine"), ["list"])).out).toBe(
      "No machine names recorded yet."
    );

    const self = loadMachine();
    recordMachineNames();
    named("macbook", "2026-09-01T10:00:00.000Z");
    const { out } = await printed(identityCommand("machine"), ["list"]);

    expect(out).toContain("macbook (6484) — darwin, named 2026-09-01");
    expect(out).toContain(`${self.label} (${self.id.slice(0, 4)}) — ${self.os}`);
    expect(out).toContain("(this machine)");
  });

  test("an actor has no list", async () => {
    const { code } = await printed(identityCommand("actor"), ["list"]);

    expect(code).not.toBe(0);
  });
});

describe("pal cli silver", () => {
  test("lists each table with the window it reads", async () => {
    expect((await printed(silverCommand, [])).out).toBe(
      "machine-names — Every name each synced machine has had, oldest first (all of bronze)"
    );
  });

  test("rebuilds every table, or the ones named", async () => {
    named("macbook", "2026-09-01T10:00:00.000Z");

    expect((await printed(silverCommand, ["rebuild"])).out).toBe(
      "Rebuilt machine-names from bronze"
    );
    expect((await printed(silverCommand, ["rebuild", "machine-names"])).code).toBe(0);
    expect(knownMachines()[0]?.label).toBe("macbook");
  });

  test("refuses a table it does not know", async () => {
    expect((await printed(silverCommand, ["rebuild", "nope"])).code).not.toBe(0);
  });
});

describe("silver files", () => {
  test("never leave the machine", () => {
    expect(syncKindOf("records/silver/machine-names/2026-09.json")).toBeNull();
  });
});
