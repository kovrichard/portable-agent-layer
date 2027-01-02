/**
 * One process at a time does a piece of background work. A lock nobody renewed
 * for ten minutes was left behind by a crash and is taken over.
 */

import { statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { paths } from "./paths";

const STALE_MS = 10 * 60_000;

function isFresh(lock: string, now: number): boolean {
  try {
    return now - statSync(lock).mtimeMs < STALE_MS;
  } catch {
    return false;
  }
}

const write = (lock: string, flag: "w" | "wx") =>
  writeFileSync(lock, String(process.pid), { flag });

function take(lock: string, now: number): boolean {
  try {
    write(lock, "wx");

    return true;
  } catch {
    if (isFresh(lock, now)) return false;
    write(lock, "w");

    return true;
  }
}

/** Runs `work` alone; null while another process is at it. Long work calls `renew` between its steps. */
export async function whileAlone<T>(
  lockFile: string,
  work: (renew: () => void) => Promise<T>,
  now: number = Date.now()
): Promise<T | null> {
  const lock = resolve(paths.state(), lockFile);
  if (!take(lock, now)) return null;

  try {
    return await work(() => write(lock, "w"));
  } finally {
    await rm(lock, { force: true });
  }
}
