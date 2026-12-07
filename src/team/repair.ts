/**
 * Puts back team objects that vanished from the store. Every member keeps the
 * sealed bytes of each segment, manifest and key wrap it uploaded or verified,
 * and team bronze holds the signed log, so anyone can restore them; signatures,
 * hashes and the log's commitments still check, so a restore cannot forge.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import type { BlobStore } from "../sync/blob-store";
import { logName } from "./log";
import { sealedCopy } from "./streams-state";
import { recordedEntries } from "./team-bronze";

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir).flatMap((entry) => {
    const path = resolve(dir, entry);

    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

interface Kept {
  name: string;
  bytes: () => Uint8Array;
}

/** The objects this machine could restore: its sealed copies and every log entry team bronze holds. */
function keptObjects(home: string, team: string): Kept[] {
  const root = sealedCopy(home, team, "");
  const sealed = filesUnder(root).map((path) => ({
    name: relative(root, path).split(sep).join("/"),
    bytes: () => new Uint8Array(readFileSync(path)),
  }));
  const entries = recordedEntries(home, team).map((raw, n) => ({
    name: logName(n),
    bytes: () => new TextEncoder().encode(raw),
  }));

  return [...entries, ...sealed];
}

/** Re-uploads every kept object the store no longer has; returns their names. */
export async function repairTeam(
  home: string,
  team: string,
  store: BlobStore
): Promise<string[]> {
  const restored: string[] = [];

  for (const { name, bytes } of keptObjects(home, team)) {
    if (await store.get(name)) continue;
    await store.put(name, bytes(), { ifAbsent: true });
    restored.push(name);
  }

  return restored;
}
