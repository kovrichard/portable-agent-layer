/**
 * When stale items are closed: at the first session start of the day, by one
 * process. The first pass that would ever close something only announces it.
 */

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { logError } from "../core/log";
import { stateDir } from "../core/paths";
import { isEnabled } from "../core/settings";
import { announceStaleItems, closeStaleItems, type StaleCount } from "./stale-items";
import { readStale, type StaleOptions } from "./stale-pass";

export const CLOSING_SETTING = "closeStaleItems";

export const closingIsOn = () => isEnabled(CLOSING_SETTING);

const claimsDir = () => resolve(stateDir(), "stale-work", "days");
const announcedFile = () => resolve(stateDir(), "stale-work", "announced");

/** One file per day, which only one process can create, so two sessions starting at once never both close. */
function claimDay(day: string): boolean {
  const dir = claimsDir();
  mkdirSync(dir, { recursive: true });

  try {
    writeFileSync(resolve(dir, day), "", { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw err;
  }

  for (const earlier of readdirSync(dir).filter((name) => name < day))
    rmSync(resolve(dir, earlier), { force: true });

  return true;
}

/** An announcement to pass on to the user, or null once closing is under way. */
function closeOrAnnounce(options: StaleOptions): StaleCount | null {
  const pass = readStale(options);

  if (pass.everClosed || existsSync(announcedFile())) {
    closeStaleItems(options, pass);

    return null;
  }

  const announced = announceStaleItems(options, pass);
  if (announced) writeFileSync(announcedFile(), "");

  return announced;
}

/** An item can only go stale when its project gains a worked day, so once a day is enough. */
export function closeStaleItemsOncePerDay(options: StaleOptions = {}): StaleCount | null {
  const now = options.now ?? new Date();

  try {
    if (!closingIsOn() || !claimDay(now.toISOString().slice(0, 10))) return null;

    return closeOrAnnounce({ ...options, now });
  } catch (err) {
    logError("progress:stale", err);

    return null;
  }
}
