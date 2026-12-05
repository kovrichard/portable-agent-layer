/** What session start sets off for dyepack: fresh canaries for this session, and new hits at most once an hour. */

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { logError } from "../core/log";
import { palPkg, paths } from "../core/paths";
import { dyepackConnection, type Fetch, rotateDyepack } from "./dyepack";
import { collectDyepackHits } from "./dyepack-hits";

// 2026-12-05: hits are rare and nothing alerts on them yet, so an hourly pull is plenty and keeps session starts cheap
const PULL_EVERY_MS = 60 * 60 * 1000;

const lastPullFile = () => resolve(paths.state(), "dyepack-pull.json");

function pullDue(now: number): boolean {
  if (!existsSync(lastPullFile())) return true;

  try {
    const { at } = JSON.parse(readFileSync(lastPullFile(), "utf-8")) as { at: number };

    return now - at >= PULL_EVERY_MS;
  } catch {
    return true;
  }
}

/** Rotates the canaries for `session` and pulls hits when an hour has passed since the last pull. */
export async function refreshDyepack(
  session: string | undefined,
  fetcher: Fetch = fetch,
  home: string = homedir(),
  now: number = Date.now()
): Promise<string[]> {
  if (!dyepackConnection()) return ["Not connected."];

  const report = await rotateDyepack(session, fetcher, home);

  if (!pullDue(now)) return report;

  const fresh = (await collectDyepackHits(fetcher)) ?? [];
  await writeFile(lastPullFile(), `${JSON.stringify({ at: now })}\n`);

  return [...report, `${fresh.length} new hits.`];
}

const refreshCommand = (session: string | undefined) => [
  resolve(palPkg(), "src", "cli", "index.ts"),
  "cli",
  "honeytoken",
  "refresh",
  ...(session ? ["--session", session] : []),
];

/** Session start's whole cost when not connected: one file check. Otherwise the refresh runs detached and never holds the session up. */
export function dyepackOnStart(session: string | undefined): void {
  try {
    if (!dyepackConnection()) return;

    const child = spawn("bun", refreshCommand(session), {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
  } catch (err) {
    logError("dyepack", err);
  }
}
