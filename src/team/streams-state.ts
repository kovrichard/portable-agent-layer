/**
 * What this machine remembers about the team streams between syncs: how much of
 * its own stream it uploaded, how far it applied each other stream, and the last
 * signed manifest of each, kept so a deleted one can be put back.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { stateDir } from "../core/paths";

export interface SegmentRef {
  seq: number;
  eid: string;
  hash: string;
}

export interface StreamsState {
  /** Own stream: lines uploaded, manifest counter, the segments listed. */
  pushed: { lines: number; counter: number; segments: SegmentRef[] };
  /** Per `<member>/<stream>`: the last seq applied and the highest counter seen. */
  applied: Record<string, { seq: number; counter: number }>;
}

const EMPTY: StreamsState = {
  pushed: { lines: 0, counter: 0, segments: [] },
  applied: {},
};

const stateFile = (home: string, team: string) =>
  resolve(stateDir(home), "team", team, "streams.json");

export function readStreamsState(home: string, team: string): StreamsState {
  if (!existsSync(stateFile(home, team))) return structuredClone(EMPTY);

  try {
    return JSON.parse(readFileSync(stateFile(home, team), "utf-8")) as StreamsState;
  } catch {
    return structuredClone(EMPTY);
  }
}

export function saveStreamsState(home: string, team: string, state: StreamsState): void {
  mkdirSync(dirname(stateFile(home, team)), { recursive: true });
  writeFileSync(stateFile(home, team), `${JSON.stringify(state, null, 2)}\n`);
}

/** The sealed copy of every object this machine uploaded or verified, for `team repair`; a name that leaves the folder throws. */
export function sealedCopy(home: string, team: string, name: string): string {
  const root = resolve(stateDir(home), "team", team, "sealed");
  const path = resolve(root, ...name.split("/"));
  const inside = relative(root, path);
  if (inside.startsWith("..") || isAbsolute(inside))
    throw new Error(`${name} lies outside the sealed copies`);

  return path;
}

export function keepSealed(home: string, team: string, name: string, bytes: Uint8Array) {
  const path = sealedCopy(home, team, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}
