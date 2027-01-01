import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadSettingsTemplate } from "../src/targets/settings-merge";

const PKG = resolve(import.meta.dir, "..").replaceAll("\\", "/");
const TEMPLATE = resolve(PKG, "assets/templates/settings.claude.json");

interface Marketplace {
  name: string;
  plugins: { name: string; source: string }[];
  renames: Record<string, string | null>;
  forceRemoveDeletedPlugins: boolean;
}

const marketplace: Marketplace = JSON.parse(
  readFileSync(resolve(PKG, ".claude-plugin/marketplace.json"), "utf-8")
);

describe("the Claude Code settings template", () => {
  const settings = loadSettingsTemplate(TEMPLATE, PKG) as {
    enabledPlugins?: Record<string, boolean>;
    extraKnownMarketplaces?: Record<string, unknown>;
  };

  test("names exactly the plugins PAL's marketplace lists", () => {
    expect(settings.extraKnownMarketplaces?.pal).toBeDefined();
    expect(Object.keys(settings.enabledPlugins ?? {})).toEqual(
      marketplace.plugins.map((plugin) => `${plugin.name}@${marketplace.name}`)
    );
  });

  test("turns on the status band, so a required data move shows on every machine", () => {
    expect(settings.enabledPlugins?.["pal-status@pal"]).toBe(true);
  });
});

describe("PAL's marketplace", () => {
  test("lists only plugins whose folder ships", () => {
    const missing = marketplace.plugins.filter(
      (plugin) => !existsSync(resolve(PKG, plugin.source, ".claude-plugin/plugin.json"))
    );
    expect(missing).toEqual([]);
  });

  test("tells Claude Code the dark factory is gone, so it uninstalls its copy", () => {
    expect(marketplace.renames).toEqual({ "dark-factory": null });
    expect(marketplace.forceRemoveDeletedPlugins).toBe(true);
  });
});
