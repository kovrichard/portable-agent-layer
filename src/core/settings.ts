/**
 * PalSettings — single source of truth for the settings file (see settingsPath).
 *
 * Reads once, caches in memory for the process lifetime.
 * All consumers import from here instead of reading the file directly.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Mode } from "./modes";
import { palHome } from "./paths";

// ── Types ──

interface Identity {
  ai: { name: string; fullName: string; displayName: string; catchphrase: string };
  principal: { name: string; timezone: string };
}

export interface PalSettingsData {
  /** How much the agent does without being asked; a project's entry wins over the default. */
  mode?: { default?: Mode; projects?: Record<string, Mode> };
  identity?: {
    ai?: { name?: string; fullName?: string; displayName?: string; catchphrase?: string };
    principal?: { name?: string; timezone?: string };
  };
  loadAtStartup?: { files?: string[] };
  dynamicContext?: Record<string, boolean>;
  /** Git co-author attribution opt-in. `decided` gates the one-time prompt. */
  attribution?: { enabled?: boolean; decided?: boolean };
  /** Daily unattended self-update opt-in. `decided` gates the one-time prompt. */
  autoUpdate?: { enabled?: boolean; decided?: boolean };
  /** Release channel plain and unattended updates follow. Absent means stable. */
  updateChannel?: "stable" | "canary";
  /**
   * Action-ledger user extension. `redactPaths` adds to the built-in set of
   * paths whose contents are never stored; it cannot shrink it.
   */
  ledger?: { redactPaths?: string[] };
  /** How many backups and how many days of raw transcripts PAL keeps. Absent keeps everything. */
  retention?: { weeklyBackups?: number; migrationBackups?: number; rawDays?: number };
  /** Daily anonymous heartbeat that counts installs. On unless disabled. */
  telemetry?: { enabled?: boolean; noticeShown?: boolean };
  /** Control-room ranking knobs and attention sources — see src/tools/control-room/prefs.ts. */
  controlRoom?: Record<string, unknown>;
  /** Contextual-steering user extension: personal rules + shipped rules to suppress by tag. */
  steering?: {
    disable?: string[];
    rules?: Array<{ tag: string; pattern: string; snippet: string }>;
  };
  /** The names pal cli privacy check looks for, besides or instead of the built-in ones. */
  privacy?: { names?: string[]; builtInNames?: boolean };
  /** How often a model may look at a skill after its use; dynamicContext.skillChecks switches it all off. */
  skillChecks?: { perDay?: number };
  /** What this machine shares with the team; default deny. */
  team?: {
    share?: Array<{ remote?: string; project?: string; events?: string[] }>;
    never?: Array<{ project: string }>;
  };
  /** The advisor per agent: "off", a tier or a model id. An absent agent is off. */
  advisor?: Record<string, string>;
  /** System One judgments: provider, pinned model and the callers in shadow or live. Absent means every caller is off. */
  systemOne?: {
    provider?: string;
    model?: string;
    callers?: Record<string, "shadow" | "live">;
    /** Media the injection screen sends to the shield; off means logged as skipped. */
    screenMedia?: { images?: boolean; pdfs?: boolean };
  };
  [key: string]: unknown;
}

const IDENTITY_DEFAULTS: Identity = {
  ai: {
    name: "Assistant",
    fullName: "AI Assistant",
    displayName: "ASSISTANT",
    catchphrase: "",
  },
  principal: { name: "User", timezone: "" },
};

// ── Singleton ──

let cached: { home: string; data: PalSettingsData } | null = null;

export const SETTINGS_FILE = "settings.json";

/** Where settings lived before they moved to the PAL home's root. */
export function formerSettingsPath(home: string = palHome()): string {
  return resolve(home, "memory", "pal-settings.json");
}

/**
 * The settings file: `~/.pal/settings.json`, or the former
 * `memory/pal-settings.json` while the owner has not run the move. Once the new
 * file exists it wins, so a late write to the old path never sends it back.
 */
export function settingsPath(home: string = palHome()): string {
  const current = resolve(home, SETTINGS_FILE);
  if (existsSync(current)) return current;
  const former = formerSettingsPath(home);

  return existsSync(former) ? former : current;
}

function readSettingsFile(p: string): PalSettingsData {
  if (!existsSync(p)) return {};

  try {
    return JSON.parse(readFileSync(p, "utf-8")) as PalSettingsData;
  } catch {
    return {};
  }
}

/** Read once per PAL home until reload() or write(): a lookup costs no file system call. */
function load(): PalSettingsData {
  const home = palHome();
  if (cached?.home !== home)
    cached = { home, data: readSettingsFile(settingsPath(home)) };

  return cached.data;
}

/** Force re-read from disk (useful after writes) */
export function reload(): PalSettingsData {
  cached = null;

  return load();
}

// ── Public API ──

/** Get the raw settings data */
export function raw(): PalSettingsData {
  return load();
}

/** Get resolved identity with defaults */
export function identity(): Identity {
  const data = load();
  const ai = data.identity?.ai ?? {};
  const principal = data.identity?.principal ?? {};
  const name = ai.name || IDENTITY_DEFAULTS.ai.name;
  const catchphrase = (ai.catchphrase || "").replace("{name}", name);

  return {
    ai: {
      name,
      fullName: ai.fullName || IDENTITY_DEFAULTS.ai.fullName,
      displayName: ai.displayName || IDENTITY_DEFAULTS.ai.displayName,
      catchphrase,
    },
    principal: {
      name: principal.name || IDENTITY_DEFAULTS.principal.name,
      timezone: principal.timezone || IDENTITY_DEFAULTS.principal.timezone,
    },
  };
}

/** Check if a dynamic context section is enabled (defaults to true) */
export function isEnabled(key: string): boolean {
  return load().dynamicContext?.[key] !== false;
}

/** Check if an opt-in dynamic context section is enabled (defaults to false) */
export function isOptedIn(key: string): boolean {
  return load().dynamicContext?.[key] === true;
}

export function telemetryEnabled(): boolean {
  return load().telemetry?.enabled !== false;
}

export function retentionSettings(): NonNullable<PalSettingsData["retention"]> {
  return load().retention ?? {};
}

/** A few skills are new or changed on one day; a known one takes one call in 32 uses, and a use past the limit only waits for the next. */
const SKILL_CHECKS_PER_DAY = 3;

export function skillChecksPerDay(): number {
  const asked: unknown = load().skillChecks?.perDay;

  return typeof asked === "number" ? asked : SKILL_CHECKS_PER_DAY;
}

export function systemOneSettings(): PalSettingsData["systemOne"] {
  return load().systemOne;
}

/** Get the loadAtStartup file list */
export function startupFiles(): string[] {
  return load().loadAtStartup?.files ?? [];
}

/** Write settings back to disk and bust cache */
export function write(data: PalSettingsData): void {
  writeFileSync(settingsPath(), `${JSON.stringify(data, null, 2)}\n`, "utf-8");
  cached = null;
}
