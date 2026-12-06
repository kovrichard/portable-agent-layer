/**
 * PAL's entries in Claude Code's auto mode lists. The classifier reads them
 * from user settings only, so PAL keeps its own entries there next to the
 * user's: each one is named "PAL …:", which is how update and uninstall find it.
 */

type Settings = Record<string, unknown>;

const AUTO_MODE_LISTS = ["environment", "allow", "soft_deny", "hard_deny"] as const;

type AutoMode = Partial<Record<(typeof AUTO_MODE_LISTS)[number], unknown>>;

/** Claude Code splices its built-in entries in where this marker stands. */
const DEFAULTS = "$defaults";

const PAL_ENTRY = /^PAL [^:]+:/;

const isPalEntry = (entry: unknown) => typeof entry === "string" && PAL_ENTRY.test(entry);

function autoModeOf(settings: Settings): AutoMode | undefined {
  const mode = settings.autoMode;

  return mode && typeof mode === "object" ? (mode as AutoMode) : undefined;
}

/** The user's own entries; a list the user never set means the defaults. */
const ownEntries = (list: unknown): unknown[] =>
  Array.isArray(list) ? list.filter((e) => !isPalEntry(e)) : [DEFAULTS];

/** Replaces PAL's entries in each list the template names, keeping the user's and the defaults. */
export function mergeAutoMode(result: Settings, template: Settings): void {
  const pal = autoModeOf(template);
  if (!pal) return;
  const mode = { ...autoModeOf(result) };

  for (const list of AUTO_MODE_LISTS) {
    const palEntries = pal[list];
    if (Array.isArray(palEntries))
      mode[list] = [...ownEntries(mode[list]), ...palEntries];
  }

  result.autoMode = mode;
}

const onlyDefaults = (list: unknown[]) =>
  list.length === 0 || (list.length === 1 && list[0] === DEFAULTS);

/** Takes PAL's entries out again; a list left with only the defaults goes, and so does an empty block. */
export function unmergeAutoMode(result: Settings): void {
  const mode = autoModeOf(result);
  if (!mode) return;
  const kept: AutoMode = { ...mode };

  for (const list of AUTO_MODE_LISTS) {
    if (!Array.isArray(mode[list])) continue;
    const own = ownEntries(mode[list]);
    if (onlyDefaults(own)) delete kept[list];
    else kept[list] = own;
  }

  if (Object.keys(kept).length === 0) delete result.autoMode;
  else result.autoMode = kept;
}
