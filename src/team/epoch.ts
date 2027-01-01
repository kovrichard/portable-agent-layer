/**
 * Team keys. Each epoch has one random key E, wrapped to every member who may
 * read at `epoch/<eid>/to/<member>` with X-Wing; the signed log names the epoch
 * and commits to E, so a wrap that opens to any other key is refused.
 */

import type { BlobStore } from "../sync/blob-store";
import type { Identity } from "./identity";
import { appendEntry, statesOf, type TeamLog } from "./log";
import { can, type Epoch, type Member } from "./log-rules";
import { decapsulate, encapsulateTo } from "./pq";
import { deriveKey, open, seal, sha384Hex } from "./seal";
import { keepSealed } from "./streams-state";

type Bytes = Uint8Array<ArrayBuffer>;

export class TeamKeyError extends Error {}

const wrapName = (eid: string, member: string) => `epoch/${eid}/to/${member}`;
const wrapPlace = (eid: string, member: string) => `pal-team-wrap/v1|${eid}|${member}`;
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const bytes = (text: string) => new Uint8Array(Buffer.from(text, "base64"));

function commitTo(eid: string, key: Bytes): string {
  return sha384Hex(Buffer.concat([Buffer.from(`pal-team-epoch-commit/v1|${eid}|`), key]));
}

export function currentEpoch(log: TeamLog): Epoch {
  const epoch = log.state.epochs.at(-1);
  if (!epoch) throw new TeamKeyError("The team has no key yet");

  return epoch;
}

/** The members who may read, and so receive the team key. */
export function readers(log: TeamLog): Member[] {
  return [...log.state.members.values()].filter((m) => can(log.state, m.member, "read"));
}

/**
 * Wraps E to each member and stores each wrap where only that
 * member looks. Given a home, this machine keeps a copy for `team repair`.
 */
export async function wrapEpochKey(
  store: BlobStore,
  log: TeamLog,
  eid: string,
  key: Bytes,
  members: Member[],
  home?: string
): Promise<void> {
  const capsules = encapsulateTo(members.map((m) => bytes(m.kemPublicKey)));

  for (const [i, member] of members.entries()) {
    const place = wrapPlace(eid, member.member);
    const wrapKey = await deriveKey(capsules[i].sharedSecret as Bytes, log.team, place);
    const wrap = {
      ct: b64(capsules[i].ciphertext),
      sealed: b64(await seal(wrapKey, key, place)),
    };
    const name = wrapName(eid, member.member);
    const blob = new TextEncoder().encode(JSON.stringify(wrap));
    await store.put(name, blob);

    if (home) keepSealed(home, log.team, name, blob);
  }
}

/** A new team key: wrapped to every reader first, then named in the log, so a crash just reruns. */
export async function startEpoch(
  store: BlobStore,
  log: TeamLog,
  me: Identity,
  home?: string
): Promise<TeamLog> {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const eid = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex");
  await wrapEpochKey(store, log, eid, key, readers(log), home);

  return appendEntry(store, log, me, { kind: "epoch", eid, commit: commitTo(eid, key) });
}

/** True when someone lost read after the current key began, so they still hold it and it must be replaced. */
export function keyOutlivesReader(log: TeamLog): boolean {
  const keyAt = log.entries.findLastIndex((e) => e.body.kind === "epoch");
  if (keyAt < 0) return false;
  const states = statesOf(log);

  return states.slice(keyAt + 1).some((after, i) => {
    const before = states[keyAt + i];

    return [...before.members.keys()].some(
      (m) => can(before, m, "read") && !can(after, m, "read")
    );
  });
}

function parseWrap(blob: Uint8Array, eid: string): { ct: string; sealed: string } {
  try {
    return JSON.parse(new TextDecoder().decode(blob));
  } catch {
    throw new TeamKeyError(`your wrap of team key ${eid} is damaged`);
  }
}

export type EpochKeys = (epoch: Epoch) => Promise<Bytes>;

/** Asks `keyOf` once per epoch, so a team key is downloaded once however many segments it opens. */
export function keptEpochKeys(keyOf: EpochKeys): EpochKeys {
  const kept = new Map<string, Promise<Bytes>>();

  return (epoch) => {
    const key = kept.get(epoch.eid) ?? keyOf(epoch);
    kept.set(epoch.eid, key);

    return key;
  };
}

/** This member's copy of an epoch's key, checked against the log's commitment; given a home, the checked wrap is kept for `team repair`. */
export async function epochKey(
  store: BlobStore,
  log: TeamLog,
  me: Identity,
  epoch: Epoch,
  home?: string
): Promise<Bytes> {
  const blob = await store.get(wrapName(epoch.eid, me.member));
  if (!blob)
    throw new TeamKeyError(`no copy of team key ${epoch.eid} was wrapped to you`);
  const wrap = parseWrap(blob, epoch.eid);
  const place = wrapPlace(epoch.eid, me.member);
  const shared = decapsulate(me.kem.secretKey, bytes(wrap.ct)) as Bytes;
  const key = await open(
    await deriveKey(shared, log.team, place),
    bytes(wrap.sealed) as Bytes,
    place
  );

  if (commitTo(epoch.eid, key) !== epoch.commit)
    throw new TeamKeyError(`your copy of team key ${epoch.eid} does not match the log`);

  if (home) keepSealed(home, log.team, wrapName(epoch.eid, me.member), blob);

  return key;
}
