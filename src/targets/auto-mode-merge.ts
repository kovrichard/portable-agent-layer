/**
 * PAL's entries in Claude Code's auto mode lists. The classifier reads them
 * from user settings only, so PAL keeps its own entries there next to the
 * user's. Each starts with "[PAL] ", which is how update and uninstall find
 * them; nothing else in the block is ever changed or removed.
 */

type Settings = Record<string, unknown>;

const AUTO_MODE_LISTS = ["environment", "allow", "soft_deny", "hard_deny"] as const;

type AutoMode = Partial<Record<(typeof AUTO_MODE_LISTS)[number], unknown>>;

/** Claude Code splices its built-in entries in where this marker stands. */
const DEFAULTS = "$defaults";

const isPalEntry = (entry: unknown) => String(entry).startsWith("[PAL] ");

const isBlock = (value: unknown): value is AutoMode =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** A list the user never set means the defaults; their own list keeps every entry of theirs. */
function withPalEntries(list: unknown, palEntries: unknown[]): unknown[] {
  const own =
    list === undefined ? [DEFAULTS] : (list as unknown[]).filter((e) => !isPalEntry(e));

  return [...own, ...palEntries];
}

/** Puts the template's entries in each list it names; a block or list that is not one PAL can read stays as it is. */
export function mergeAutoMode(result: Settings, template: Settings): void {
  const pal = template.autoMode;
  if (!isBlock(pal)) return;
  const current = result.autoMode ?? {};
  if (!isBlock(current)) return;
  const mode = { ...current };

  for (const list of AUTO_MODE_LISTS) {
    const palEntries = pal[list];
    const userList = mode[list];

    if (!Array.isArray(palEntries)) continue;

    if (userList !== undefined && !Array.isArray(userList)) continue;
    mode[list] = withPalEntries(userList, palEntries);
  }

  result.autoMode = mode;
}

const onlyDefaults = (list: unknown[]) =>
  list.length === 0 || (list.length === 1 && list[0] === DEFAULTS);

/** Takes PAL's entries out; a list PAL emptied back to the defaults goes, and the block when PAL emptied it. */
export function unmergeAutoMode(result: Settings): void {
  const mode = result.autoMode;
  if (!isBlock(mode)) return;
  const kept: AutoMode = { ...mode };

  for (const list of AUTO_MODE_LISTS) {
    const entries = mode[list];
    if (!Array.isArray(entries) || !entries.some(isPalEntry)) continue;
    const own = entries.filter((e) => !isPalEntry(e));
    if (onlyDefaults(own)) delete kept[list];
    else kept[list] = own;
  }

  const emptiedByPal = Object.keys(kept).length === 0 && Object.keys(mode).length > 0;
  if (emptiedByPal) delete result.autoMode;
  else result.autoMode = kept;
}
