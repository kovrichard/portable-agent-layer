/**
 * Puts back team objects that vanished from the store. Every member keeps the
 * sealed bytes of each segment and manifest it uploaded or verified, so anyone
 * can restore them; signatures and hashes still check, so a restore cannot forge.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import type { BlobStore } from "../sync/blob-store";
import { sealedCopy } from "./streams-state";

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir).flatMap((entry) => {
    const path = resolve(dir, entry);

    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** The object names this machine could restore, with their sealed bytes on disk. */
function keptObjects(home: string, team: string): { name: string; path: string }[] {
  const root = sealedCopy(home, team, "");

  return filesUnder(root).map((path) => ({
    name: relative(root, path).split(sep).join("/"),
    path,
  }));
}

/** Re-uploads every kept object the store no longer has; returns their names. */
export async function repairTeam(
  home: string,
  team: string,
  store: BlobStore
): Promise<string[]> {
  const restored: string[] = [];

  for (const { name, path } of keptObjects(home, team)) {
    if (await store.get(name)) continue;
    await store.put(name, new Uint8Array(readFileSync(path)), { ifAbsent: true });
    restored.push(name);
  }

  return restored;
}
