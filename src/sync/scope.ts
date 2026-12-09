/**
 * Which files travel between machines, and how. Append-only stores travel as
 * segments of new lines; every other file travels whole. Raw transcripts and
 * machine-local state never leave the machine.
 */

import { existsSync, lstatSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { bronzeStores, storesOutsideBronze } from "../bronze/bronze";
import { EXPORT_DIRS } from "../core/export-dirs";
import { palHome } from "../core/paths";

export type SyncKind = "segments" | "whole";

export interface HostedFile {
  path: string;
  kind: SyncKind;
}

const REBUILT_AT_EVERY_SESSION_END = ["memory/relationship/opinions-context.md"];

/** The user's own messages, kept for this machine's reaction audit; text never leaves the machine. */
const HOLDS_MESSAGE_TEXT = ["memory/adaptation/reaction-samples.json"];

/**
 * The ledger rotates its active file, which per-file segments cannot follow;
 * every action is also a bronze event, which does travel.
 */
const LOCAL_ONLY = [
  "records/raw",
  "records/silver",
  "records/ledger",
  // 2026-12-07: team bronze travels through the team's own store, where every machine pulls it itself
  "records/bronze/team",
  "memory/state",
  "memory/content",
  "memory/downloads",
  ...REBUILT_AT_EVERY_SESSION_END,
  ...HOLDS_MESSAGE_TEXT,
];

const SEGMENT_LOCATIONS = [...bronzeStores(), ...storesOutsideBronze()]
  .filter((store) => store.appendOnly && store.name !== "ledger")
  .map((store) => store.location);

function staysLocal(path: string): boolean {
  if (LOCAL_ONLY.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)))
    return true;

  return path.split("/").some((part) => part === "backups" || part.includes(".bak-"));
}

export function syncKindOf(path: string): SyncKind | null {
  if (staysLocal(path) || path.endsWith(".tmp")) return null;
  const inSegmentStore = SEGMENT_LOCATIONS.some((location) =>
    path.startsWith(`${location}/`)
  );

  return inSegmentStore && path.endsWith(".jsonl") ? "segments" : "whole";
}

function filesUnder(home: string, dir: string): string[] {
  const absolute = resolve(home, dir);
  if (!existsSync(absolute) || staysLocal(dir)) return [];

  return readdirSync(absolute).flatMap((entry) => {
    const path = `${dir}/${entry}`;
    const stat = lstatSync(resolve(home, path));
    if (stat.isSymbolicLink()) return [];

    return stat.isDirectory() ? filesUnder(home, path) : [path];
  });
}

/** Every file under the hosted roots that travels, with how it travels. */
/** How many files a full upload sends, and their bytes: what a key rotation costs. */
export function uploadSize(home: string = palHome()): { files: number; bytes: number } {
  const files = hostedFiles(home);
  const bytes = files.reduce((sum, f) => sum + statSync(resolve(home, f.path)).size, 0);

  return { files: files.length, bytes };
}

export function hostedFiles(home: string = palHome()): HostedFile[] {
  return EXPORT_DIRS.flatMap((root) => filesUnder(home, root)).flatMap((path) => {
    const kind = syncKindOf(path);

    return kind ? [{ path, kind }] : [];
  });
}
