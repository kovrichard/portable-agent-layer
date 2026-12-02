import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { freshTestDir } from "./lib/test-home";

// The line is injected on every prompt of every session, so its shape, its
// timezone handling and its kill switch are all pinned.

let TEST_HOME: string;

beforeEach(() => {
  TEST_HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = TEST_HOME;
  mkdirSync(resolve(TEST_HOME, "memory"), { recursive: true });
});

async function setSettings(data: Record<string, unknown>) {
  writeFileSync(resolve(TEST_HOME, "memory", "pal-settings.json"), JSON.stringify(data));
  (await import("../src/core/settings")).reload();
}

async function load() {
  return await import("../src/core/wall-clock");
}

const NOON_UTC = new Date("2026-09-05T12:34:56.000Z");

describe("the line", () => {
  test("names the weekday, the date, the minute and the zone", async () => {
    const { wallClockLine } = await load();

    expect(wallClockLine(NOON_UTC, "Europe/Budapest")).toBe(
      "Now: Sat 2026-09-05 14:34 Europe/Budapest"
    );
  });

  test("an unconfigured timezone reads as UTC", async () => {
    const { wallClockLine } = await load();

    expect(wallClockLine(NOON_UTC, "")).toBe("Now: Sat 2026-09-05 12:34 UTC");
  });

  test("a timezone Intl rejects falls back to UTC instead of throwing", async () => {
    const { wallClockLine } = await load();

    expect(wallClockLine(NOON_UTC, "Mars/Olympus_Mons")).toBe(
      "Now: Sat 2026-09-05 12:34 UTC"
    );
  });

  test("midnight is 00, not 24", async () => {
    const { wallClockLine } = await load();

    expect(wallClockLine(new Date("2026-09-05T00:05:00.000Z"), "")).toBe(
      "Now: Sat 2026-09-05 00:05 UTC"
    );
  });

  test("a zone across the date line reports its own day, not the UTC one", async () => {
    const { wallClockLine } = await load();

    expect(wallClockLine(new Date("2026-09-05T22:00:00.000Z"), "Asia/Tokyo")).toBe(
      "Now: Sun 2026-09-06 07:00 Asia/Tokyo"
    );
  });
});

describe("the timezone check the install prompt shares", () => {
  test("canonicalises a zone Intl accepts", async () => {
    const { canonicalTimeZone } = await load();

    expect(canonicalTimeZone("europe/budapest")).toBe("Europe/Budapest");
  });

  test("returns null rather than throwing on a zone Intl rejects", async () => {
    const { canonicalTimeZone, isValidTimeZone } = await load();

    expect(canonicalTimeZone("Mars/Olympus_Mons")).toBeNull();
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidTimeZone("Asia/Tokyo")).toBe(true);
  });
});

describe("the reminder", () => {
  test("wraps the line and reads the configured timezone", async () => {
    await setSettings({ identity: { principal: { timezone: "America/New_York" } } });
    const { getWallClockReminder } = await load();

    expect(getWallClockReminder(NOON_UTC)).toBe(
      "<system-reminder>Now: Sat 2026-09-05 08:34 America/New_York</system-reminder>"
    );
  });

  test("respects the wallClock kill switch", async () => {
    await setSettings({ dynamicContext: { wallClock: false } });
    const { getWallClockReminder } = await load();

    expect(getWallClockReminder(NOON_UTC)).toBeNull();
  });

  test("dates each moment in its own quarter hour, even in a zone 45 minutes off the hour", async () => {
    await setSettings({ identity: { principal: { timezone: "Asia/Kathmandu" } } });
    const { localClock, localDay } = await load();
    const lastBeforeMidnight = new Date("2026-09-05T18:14:59.999Z");
    const midnight = new Date("2026-09-05T18:15:00.000Z");

    expect(localDay(lastBeforeMidnight)).toBe("2026-09-05");
    expect(localDay(midnight)).toBe("2026-09-06");
    expect(localClock(lastBeforeMidnight)).toEqual({ hour: 23, weekday: "Sat" });
    expect(localClock(midnight)).toEqual({ hour: 0, weekday: "Sun" });
  });

  test("asks Intl once for every moment of one quarter hour", async () => {
    await setSettings({ identity: { principal: { timezone: "Asia/Tokyo" } } });
    const { localClock, localDay } = await load();
    const formatted = spyOn(Intl.DateTimeFormat.prototype, "formatToParts");

    localDay(new Date("2026-09-07T10:15:00.000Z"));
    localDay(new Date("2026-09-07T10:22:30.000Z"));
    localClock(new Date("2026-09-07T10:29:59.999Z"));

    expect(formatted).toHaveBeenCalledTimes(1);
    formatted.mockRestore();
  });

  test("checks a configured zone with Intl once, however many moments it dates", async () => {
    await setSettings({ identity: { principal: { timezone: "Pacific/Auckland" } } });
    const { localDay } = await load();
    const resolved = spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");

    for (const hour of [1, 5, 9]) localDay(new Date(Date.UTC(2026, 8, 7, hour)));

    expect(resolved).toHaveBeenCalledTimes(1);
    resolved.mockRestore();
  });

  test("dates the same instant again by the zone set now, not the one it was first read in", async () => {
    const instant = new Date("2026-09-05T23:30:00.000Z");
    await setSettings({ identity: { principal: { timezone: "Europe/Budapest" } } });
    const { localDay } = await load();
    expect(localDay(instant)).toBe("2026-09-06");

    await setSettings({ identity: { principal: { timezone: "America/New_York" } } });
    expect(localDay(instant)).toBe("2026-09-05");
  });

  test("stays cheap: the whole reminder fits in one short line", async () => {
    await setSettings({ identity: { principal: { timezone: "Europe/Budapest" } } });
    const { getWallClockReminder } = await load();

    const reminder = getWallClockReminder(NOON_UTC) as string;
    expect(reminder.split("\n")).toHaveLength(1);
    expect(reminder.length).toBeLessThan(100);
  });
});
