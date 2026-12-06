import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { mergeAutoMode, unmergeAutoMode } from "../src/targets/auto-mode-merge";
import { loadSettingsTemplate } from "../src/targets/settings-merge";

const TEMPLATE = {
  autoMode: {
    environment: ["[PAL] Home: private"],
    soft_deny: ["[PAL] Self-Approval: no --yes"],
  },
};

const merged = (settings: Record<string, unknown>) => {
  const result = structuredClone(settings);
  mergeAutoMode(result, TEMPLATE);

  return result;
};

const unmerged = (settings: Record<string, unknown>) => {
  const result = structuredClone(settings);
  unmergeAutoMode(result);

  return result;
};

describe("mergeAutoMode", () => {
  test("adds PAL's entries after the defaults when the user set no list", () => {
    expect(merged({}).autoMode).toEqual({
      environment: ["$defaults", "[PAL] Home: private"],
      soft_deny: ["$defaults", "[PAL] Self-Approval: no --yes"],
    });
  });

  test("keeps every entry of the user's, and leaves out the defaults the user left out", () => {
    const mode = merged({
      autoMode: { environment: ["Trusted repo: mine"], allow: ["Mine: yes"] },
    }).autoMode;

    expect(mode).toEqual({
      environment: ["Trusted repo: mine", "[PAL] Home: private"],
      allow: ["Mine: yes"],
      soft_deny: ["$defaults", "[PAL] Self-Approval: no --yes"],
    });
  });

  test("replaces PAL entries an older version wrote, without doubling the current ones", () => {
    const once = merged({ autoMode: { environment: ["$defaults", "[PAL] Old: gone"] } });

    expect(merged(once).autoMode).toMatchObject({
      environment: ["$defaults", "[PAL] Home: private"],
    });
  });

  test("keeps a user's entry that only looks like PAL's", () => {
    const own = ["PAL notes: mine", " [PAL] x", "[PAL]x", "Mine [PAL] y", 3];

    expect(merged({ autoMode: { environment: own } }).autoMode).toMatchObject({
      environment: [...own, "[PAL] Home: private"],
    });
  });

  test("leaves a list that is not an array as the user wrote it", () => {
    expect(merged({ autoMode: { environment: "junk" } }).autoMode).toEqual({
      environment: "junk",
      soft_deny: ["$defaults", "[PAL] Self-Approval: no --yes"],
    });
  });

  test("leaves a block that is not an object as the user wrote it", () => {
    expect(merged({ autoMode: "junk" })).toEqual({ autoMode: "junk" });
    expect(merged({ autoMode: ["junk"] })).toEqual({ autoMode: ["junk"] });
  });

  test("adds nothing when the template has no block", () => {
    const result = { autoMode: { allow: ["Mine: yes"] } };
    mergeAutoMode(result, {});
    mergeAutoMode(result, { autoMode: ["[PAL] x"] });

    expect(result).toEqual({ autoMode: { allow: ["Mine: yes"] } });
  });
});

describe("unmergeAutoMode", () => {
  test("removes what merge added, leaving no block behind", () => {
    expect(unmerged(merged({}))).toEqual({});
  });

  test("keeps the user's entries, their lists and a defaults-only list of their own", () => {
    const result = unmerged(
      merged({
        autoMode: {
          environment: ["Trusted repo: mine"],
          hard_deny: ["$defaults"],
          allow: ["$defaults", "Mine: yes"],
        },
      })
    );

    expect(result).toEqual({
      autoMode: {
        environment: ["Trusted repo: mine"],
        hard_deny: ["$defaults"],
        allow: ["$defaults", "Mine: yes"],
      },
    });
  });

  test("keeps the defaults marker when the user's own entry follows it", () => {
    expect(
      unmerged(merged({ autoMode: { environment: ["$defaults", "Mine: x"] } }))
    ).toEqual({ autoMode: { environment: ["$defaults", "Mine: x"] } });
  });

  test("drops a list that held only PAL entries, even without the defaults marker", () => {
    expect(unmerged({ autoMode: { environment: ["[PAL] Old: x"] } })).toEqual({});
  });

  test("keeps an empty block of the user's", () => {
    expect(unmerged({ autoMode: {} })).toEqual({ autoMode: {} });
  });

  test("leaves a list or block that is not one PAL wrote alone", () => {
    expect(unmerged({ autoMode: { environment: "junk" } })).toEqual({
      autoMode: { environment: "junk" },
    });
    expect(unmerged({ autoMode: null })).toEqual({ autoMode: null });
    expect(unmerged({ autoMode: "junk" })).toEqual({ autoMode: "junk" });
    expect(unmerged({ autoMode: ["[PAL] x"] })).toEqual({ autoMode: ["[PAL] x"] });
    expect(unmerged({})).toEqual({});
  });
});

describe("the shipped auto mode entries", () => {
  const shipped = loadSettingsTemplate(
    resolve(import.meta.dir, "../assets/templates/settings.claude.json"),
    "/pkg"
  );
  const mode = shipped.autoMode as Record<string, string[]>;

  test("every entry carries PAL's marker, so update and uninstall can find it", () => {
    const entries = Object.values(mode).flat();

    expect(entries.length).toBeGreaterThan(0);

    for (const entry of entries) expect(entry).toStartWith("[PAL] ");
  });

  test("never ships the defaults marker or a hard deny of its own", () => {
    expect(mode.hard_deny).toBeUndefined();
    expect(Object.values(mode).flat()).not.toContain("$defaults");
  });
});
