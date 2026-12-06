import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { mergeAutoMode, unmergeAutoMode } from "../src/targets/auto-mode-merge";
import { loadSettingsTemplate } from "../src/targets/settings-merge";

const TEMPLATE = {
  autoMode: {
    environment: ["PAL home: private"],
    soft_deny: ["PAL Self-Approval: no --yes"],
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
      environment: ["$defaults", "PAL home: private"],
      soft_deny: ["$defaults", "PAL Self-Approval: no --yes"],
    });
  });

  test("keeps the user's entries, and leaves out the defaults the user left out", () => {
    const mode = merged({
      autoMode: { environment: ["Trusted repo: mine"], allow: ["Mine: yes"] },
    }).autoMode;

    expect(mode).toEqual({
      environment: ["Trusted repo: mine", "PAL home: private"],
      allow: ["Mine: yes"],
      soft_deny: ["$defaults", "PAL Self-Approval: no --yes"],
    });
  });

  test("replaces PAL entries an older version wrote, without doubling the current ones", () => {
    const once = merged({ autoMode: { environment: ["$defaults", "PAL old: gone"] } });

    expect(merged(once).autoMode).toMatchObject({
      environment: ["$defaults", "PAL home: private"],
    });
  });

  test("treats a list that is not an array as unset", () => {
    expect(merged({ autoMode: { environment: "junk" } }).autoMode).toMatchObject({
      environment: ["$defaults", "PAL home: private"],
    });
  });

  test("replaces a block that is not an object", () => {
    expect(merged({ autoMode: "junk" }).autoMode).toEqual(merged({}).autoMode);
  });

  test("leaves the block alone when the template has none", () => {
    const result = { autoMode: { allow: ["Mine: yes"] } };
    mergeAutoMode(result, {});

    expect(result).toEqual({ autoMode: { allow: ["Mine: yes"] } });
  });

  test("an entry only counts as PAL's when its name starts with PAL and a colon follows", () => {
    const mode = merged({
      autoMode: {
        environment: ["PALACE: mine", "PAL without colon", "PAL :x", "Mine, PAL x: y", 3],
      },
    }).autoMode;

    expect(mode).toMatchObject({
      environment: [
        "PALACE: mine",
        "PAL without colon",
        "PAL :x",
        "Mine, PAL x: y",
        3,
        "PAL home: private",
      ],
    });
  });
});

describe("unmergeAutoMode", () => {
  test("removes what merge added, leaving no block behind", () => {
    expect(unmerged(merged({}))).toEqual({});
  });

  test("drops a list that held only PAL entries, even without the defaults marker", () => {
    expect(unmerged({ autoMode: { environment: ["PAL old: x"] } })).toEqual({});
  });

  test("keeps the user's entries and lists PAL never touched", () => {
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
        allow: ["$defaults", "Mine: yes"],
      },
    });
  });

  test("leaves a list that is not an array, and settings without a block, alone", () => {
    expect(unmerged({ autoMode: { environment: "junk" } })).toEqual({
      autoMode: { environment: "junk" },
    });
    expect(unmerged({ autoMode: null })).toEqual({ autoMode: null });
    expect(unmerged({ autoMode: "junk" })).toEqual({ autoMode: "junk" });
    expect(unmerged({})).toEqual({});
  });
});

describe("the shipped auto mode entries", () => {
  const shipped = loadSettingsTemplate(
    resolve(import.meta.dir, "../assets/templates/settings.claude.json"),
    "/pkg"
  );

  test("every entry is named as PAL's, so update and uninstall can find it", () => {
    const lists = Object.values(shipped.autoMode as Record<string, string[]>);

    expect(lists.length).toBeGreaterThan(0);

    for (const entry of lists.flat()) expect(entry).toMatch(/^PAL [^:]+:/);
  });

  test("never ships the defaults marker or a hard deny of its own", () => {
    const mode = shipped.autoMode as Record<string, string[]>;

    expect(mode.hard_deny).toBeUndefined();
    expect(Object.values(mode).flat()).not.toContain("$defaults");
  });
});
