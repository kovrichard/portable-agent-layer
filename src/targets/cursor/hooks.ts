import { readFileSync } from "node:fs";
import { canonicalPalCmd, isOutdatedPalHook } from "../pal-hook-command";

type CursorHookEntry = {
  type: string;
  command: string;
  matcher?: string;
  timeout?: number;
};
type CursorHooks = {
  version?: number;
  hooks?: Record<string, CursorHookEntry[]>;
};

/**
 * Load a Cursor hooks template, replacing {{PKG_ROOT}} with the actual path.
 */
export function loadCursorHooksTemplate(
  templatePath: string,
  pkgRoot: string
): CursorHooks {
  const raw = readFileSync(templatePath, "utf-8");
  const resolved = raw.replaceAll("{{PKG_ROOT}}", pkgRoot);

  try {
    return JSON.parse(resolved) as CursorHooks;
  } catch (e) {
    throw new Error(`Failed to parse Cursor hooks template at ${templatePath}: ${e}`);
  }
}

/**
 * Merge PAL hooks into an existing Cursor hooks.json.
 * Deduplicates by command string within each event.
 */
export function mergeCursorHooks(
  existing: CursorHooks,
  template: CursorHooks
): CursorHooks {
  const result: CursorHooks = { ...existing, version: existing.version ?? 1 };

  if (template.hooks) {
    result.hooks ??= {};
    const palCanonical = canonicalTemplateCommands(template.hooks);
    dropEntries(
      result.hooks,
      (command) => isOutdatedPalHook(command, palCanonical) || isRetiredPalHook(command)
    );
    appendTemplateHooks(result.hooks, template.hooks);
  }

  return result;
}

type CursorHookMap = NonNullable<CursorHooks["hooks"]>;

const RETIRED_PAL_HOOKS: readonly string[] = [
  // 2026-12-18: Cursor runs sessionEnd after its shell host is gone, so every command fails; https://forum.cursor.com/t/165492
  // Re-add it once Cursor fixes this, so Cursor sessions log session_end to bronze again (ISC z21c).
  "bun run src/hooks/SessionClose.ts",
];

const isRetiredPalHook = (command: string) =>
  RETIRED_PAL_HOOKS.includes(canonicalPalCmd(command));

function dropEntries(hooks: CursorHookMap, drop: (command: string) => boolean): void {
  for (const [event, entries] of Object.entries(hooks)) {
    hooks[event] = entries.filter((e) => !drop(e.command));

    if (hooks[event].length === 0) delete hooks[event];
  }
}

function canonicalTemplateCommands(templateHooks: CursorHookMap): Set<string> {
  const palCanonical = new Set<string>();

  for (const entries of Object.values(templateHooks)) {
    for (const entry of entries) palCanonical.add(canonicalPalCmd(entry.command));
  }

  return palCanonical;
}

function appendTemplateHooks(hooks: CursorHookMap, templateHooks: CursorHookMap): void {
  for (const [event, entries] of Object.entries(templateHooks)) {
    const current = hooks[event] ?? [];

    for (const entry of entries) current.push(entry);
    hooks[event] = current;
  }
}

/**
 * Remove PAL hooks from an existing Cursor hooks.json.
 * Only removes entries whose command matches the template. Preserves user hooks.
 */
export function unmergeCursorHooks(
  existing: CursorHooks,
  template: CursorHooks
): CursorHooks {
  const result: CursorHooks = { ...existing };

  if (template.hooks && result.hooks) {
    const palCommands = new Set<string>();

    for (const entries of Object.values(template.hooks)) {
      for (const entry of entries) {
        palCommands.add(entry.command);
      }
    }

    dropEntries(
      result.hooks,
      (command) => palCommands.has(command) || isRetiredPalHook(command)
    );

    if (Object.keys(result.hooks).length === 0) delete result.hooks;
  }

  return result;
}
