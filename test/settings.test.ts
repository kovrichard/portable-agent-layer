import { beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const TEST_HOME = testHome(import.meta.file);

beforeAll(async () => {
  removeOnceReleased(TEST_HOME);
  mkdirSync(resolve(TEST_HOME, "memory"), { recursive: true });

  writeFileSync(
    resolve(TEST_HOME, "memory", "pal-settings.json"),
    JSON.stringify({
      identity: {
        ai: {
          name: "TestBot",
          fullName: "Test Bot System",
          displayName: "TESTBOT",
          catchphrase: "{name} here, ready to test.",
        },
        principal: {
          name: "TestUser",
          timezone: "UTC",
        },
      },
      dynamicContext: {
        projects: false,
        opinions: true,
      },
    })
  );

  process.env.PAL_HOME = TEST_HOME;
  const { reload } = await import("../src/core/settings");
  reload();
});

describe("identity", () => {
  test("parses AI and principal identity from pal-settings.json", async () => {
    const { identity, reload } = await import("../src/core/settings");
    reload();
    const id = identity();

    expect(id.ai.name).toBe("TestBot");
    expect(id.ai.displayName).toBe("TESTBOT");
    expect(id.ai.catchphrase).toBe("TestBot here, ready to test.");
    expect(id.principal.name).toBe("TestUser");
  });

  test("returns defaults when pal-settings.json is missing", async () => {
    const origHome = process.env.PAL_HOME;
    process.env.PAL_HOME = "/nonexistent";

    const { identity, reload } = await import("../src/core/settings");
    reload();
    const id = identity();

    expect(id.ai.name).toBe("Assistant");
    expect(id.ai.displayName).toBe("ASSISTANT");
    expect(id.principal.name).toBe("User");

    process.env.PAL_HOME = origHome;
    reload();
  });
});

describe("isEnabled", () => {
  test("returns false when explicitly disabled", async () => {
    const { isEnabled, reload } = await import("../src/core/settings");
    reload();
    expect(isEnabled("projects")).toBe(false);
  });

  test("returns true when explicitly enabled", async () => {
    const { isEnabled } = await import("../src/core/settings");
    expect(isEnabled("opinions")).toBe(true);
  });

  test("defaults to true for unset keys", async () => {
    const { isEnabled } = await import("../src/core/settings");
    expect(isEnabled("nonexistentKey")).toBe(true);
  });
});

describe("startupFiles", () => {
  test("returns empty when no files configured", async () => {
    const { startupFiles } = await import("../src/core/settings");
    expect(startupFiles()).toEqual([]);
  });
});

describe("cache", () => {
  test("a different PAL_HOME reads its own settings, not the cached ones", async () => {
    const { isEnabled, reload } = await import("../src/core/settings");
    reload();
    expect(isEnabled("projects")).toBe(false);
    const otherHome = testHome(import.meta.file, "other");
    mkdirSync(resolve(otherHome, "memory"), { recursive: true });

    try {
      process.env.PAL_HOME = otherHome;
      expect(isEnabled("projects")).toBe(true);
    } finally {
      process.env.PAL_HOME = TEST_HOME;
      removeOnceReleased(otherHome);
    }
  });

  test("a settings file that appears later is read on reload, not on every lookup", async () => {
    const { identity, reload } = await import("../src/core/settings");
    reload();
    expect(identity().principal.timezone).toBe("UTC");
    const current = resolve(TEST_HOME, "settings.json");
    writeFileSync(
      current,
      JSON.stringify({ identity: { principal: { timezone: "Europe/Budapest" } } })
    );

    try {
      expect(identity().principal.timezone).toBe("UTC");
      reload();
      expect(identity().principal.timezone).toBe("Europe/Budapest");
    } finally {
      removeOnceReleased(current);
      reload();
    }
  });
});
