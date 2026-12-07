/**
 * Puts back team objects that vanished from the store or were altered in it. Every member keeps the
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

const isManifest = (name: string) => name.endsWith("/manifest");

function parsesAsSigned(blob: Uint8Array): boolean {
  try {
    const outer = JSON.parse(new TextDecoder().decode(blob));

    return typeof outer?.manifest === "string" && typeof outer?.sig === "string";
  } catch {
    return false;
  }
}

/**
 * Whether the store's copy must be put back. Log entries, segments and wraps
 * never change, so any difference is tampering; a manifest grows with each
 * upload, so a readable one is left for its writer and its readers' checks.
 */
function needsRestore(name: string, kept: Uint8Array, held: Uint8Array | null): boolean {
  if (!held) return true;

  if (isManifest(name)) return !parsesAsSigned(held);

  return !Buffer.from(held).equals(Buffer.from(kept));
}

/** Puts back every kept object the store lost or holds altered; returns the names written. */
export async function repairTeam(
  home: string,
  team: string,
  store: BlobStore
): Promise<string[]> {
  const restored: string[] = [];

  for (const { name, bytes } of keptObjects(home, team)) {
    const kept = bytes();
    const held = await store.get(name);
    if (!needsRestore(name, kept, held)) continue;

    if (await store.put(name, kept, held ? {} : { ifAbsent: true })) restored.push(name);
  }

  return restored;
}
