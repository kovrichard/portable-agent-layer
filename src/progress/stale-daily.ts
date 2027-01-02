/**
 * When stale items are closed: at the first session start of the user's day, by one
 * process. The first pass that would ever close something only announces it, and
 * the next one waits until the user had a full day of work to say no.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { logError } from "../core/log";
import { stateDir } from "../core/paths";
import { isEnabled } from "../core/settings";
import { localDay, localDays } from "../core/wall-clock";
import { readEvents } from "./progress-tree";
import { announceStaleItems, closeStaleItems, type StaleCount } from "./stale-items";
import { workedDays } from "./stale-limit";
import { readStale, type StaleOptions } from "./stale-pass";

export const CLOSING_SETTING = "closeStaleItems";
// 2027-01-02: a day in the user's timezone can be 23 hours, and the timezone can change
const SHORTEST_NOTICE_MS = 24 * 60 * 60 * 1000;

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

/** Null when it was not announced here, or when that cannot be read, so it is announced again. */
function announcedAt(): Date | null {
  if (!existsSync(announcedFile())) return null;
  const at = new Date(readFileSync(announcedFile(), "utf-8"));

  return Number.isNaN(at.getTime()) ? null : at;
}

/** Whether a whole day the user worked on lies between the announcement and now. */
function hadTimeToSayNo(announced: Date, now: Date, file?: string): boolean {
  if (now.getTime() - announced.getTime() < SHORTEST_NOTICE_MS) return false;
  const dayOf = localDays();

  return workedDays(readEvents(file), (ts) => dayOf(new Date(ts))).some(
    (day) => day > dayOf(announced) && day < dayOf(now)
  );
}

/** An announcement to pass on to the user, or null once it was made. */
function closeOrAnnounce(options: StaleOptions, now: Date): StaleCount | null {
  const pass = readStale(options);
  const announced = announcedAt();

  if (pass.everClosed || (announced && hadTimeToSayNo(announced, now, options.file))) {
    closeStaleItems(options, pass);

    return null;
  }

  if (announced) return null;
  const count = announceStaleItems(options, pass);
  if (count) writeFileSync(announcedFile(), now.toISOString());

  return count;
}

/** An item can only go stale when its project gains a worked day, so once a day is enough. */
export function closeStaleItemsOncePerDay(options: StaleOptions = {}): StaleCount | null {
  const now = options.now ?? new Date();

  try {
    if (!closingIsOn() || !claimDay(localDay(now))) return null;

    return closeOrAnnounce({ ...options, now }, now);
  } catch (err) {
    logError("progress:stale", err);

    return null;
  }
}
