import { beforeEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { contentDir, eventsSince } from "../src/bronze/events";
import { contentFor } from "../src/bronze/evidence";
import { setSetting, shownSetting } from "../src/cli/settings-command";
import { valueAt, withValueAt } from "../src/core/setting-path";
import { raw, reload, settingsPath } from "../src/core/settings";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  writeFileSync(settingsPath(), JSON.stringify({ telemetry: { enabled: true } }));
  reload();
});

describe("pal cli settings set", () => {
  test("changes one dotted key and records the change in bronze", () => {
    expect(setSetting("telemetry.enabled", "false")).toEqual({
      previous: true,
      value: false,
    });
    expect(valueAt(raw(), "telemetry.enabled")).toBe(false);
    expect(eventsSince("setting", new Date(0))).toMatchObject([
      { key: "telemetry.enabled", change: "set" },
    ]);
    expect(contentDir()).toBeTruthy();
  });

  test("refuses a misspelled top-level key instead of writing it", () => {
    expect(() => setSetting("telemtry.enabled", "false")).toThrow(
      /unknown setting: telemtry/
    );
    expect(raw()).toEqual({ telemetry: { enabled: true } });
    expect(eventsSince("setting", new Date(0))).toEqual([]);
  });

  test("sets any key the schema declares, though the file does not have it yet", () => {
    setSetting("systemOne.provider", "typesafe");
    expect(valueAt(raw(), "systemOne.provider")).toBe("typesafe");
  });

  test.each([
    ["telemetry.enabled", "yes", "telemetry.enabled must be boolean"],
    ["controlRoom.quietAfterDays", "0", "controlRoom.quietAfterDays must be 1..365"],
    ["updateChannel", "nightly", 'updateChannel must be one of "stable", "canary"'],
  ])("refuses %s = %s: %s", (key, value, problem) => {
    expect(() => setSetting(key, value)).toThrow(problem);
    expect(raw()).toEqual({ telemetry: { enabled: true } });
  });

  test("a wrong value already in the file does not block changing another key", () => {
    writeFileSync(settingsPath(), JSON.stringify({ telemetry: { enabled: "yes" } }));
    reload();
    setSetting("updateChannel", "canary");
    expect(valueAt(raw(), "updateChannel")).toBe("canary");
  });

  test("a wrong type is explained with the key's description and a runnable example", () => {
    expect(() => setSetting("team.share", '"acme"')).toThrow(
      /team\.share must be array[\s\S]*Rules that share events[\s\S]*Example: pal cli settings set team\.share '\[\{"remote"/
    );
  });

  test("JSON whose quotes the shell removed is named as such, not as a wrong type", () => {
    expect(() => setSetting("team.share", "[acme]")).toThrow(
      /\[acme\] is not JSON[\s\S]*single quotes[\s\S]*Example: pal cli settings set team\.share/
    );
    expect(raw()).toEqual({ telemetry: { enabled: true } });
  });

  test("so is mangled JSON with a space before it", () => {
    expect(() => setSetting("team.share", " [acme]")).toThrow(/is not JSON/);
  });

  test.each([
    ["updateChannel", "canary"],
    ["identity.ai.catchphrase", "Hi, {name} here"],
  ])("%s takes a value that is not JSON as text: %s", (key, text) => {
    setSetting(key, text);
    expect(valueAt(raw(), key)).toBe(text);
  });

  test("records the value before and after the change", () => {
    setSetting("telemetry.enabled", "false");
    const [change] = eventsSince("setting", new Date(0));
    expect(contentFor(change.id)).toMatchObject({ previous: true, value: false });
  });
});

describe("pal cli settings get", () => {
  test("prints a set value as JSON", () => {
    expect(shownSetting("telemetry.enabled")).toBe("true");
  });

  test("explains an unset key by its description, default and example", () => {
    expect(shownSetting("team.share")).toMatch(
      /team\.share is not set[\s\S]*Rules that share events[\s\S]*Default: \[\][\s\S]*Example: pal cli settings set team\.share/
    );
  });

  test("lists an unset group's keys", () => {
    expect(shownSetting("team")).toMatch(
      /team is not set[\s\S]*team\.share: [\s\S]*team\.never: /
    );
  });
});

test("withValueAt leaves sibling keys alone", () => {
  expect(withValueAt({ a: { b: 1, c: 2 } }, "a.b", 3)).toEqual({ a: { b: 3, c: 2 } });
});
