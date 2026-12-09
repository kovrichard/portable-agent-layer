/**
 * A person's team identity: one X-Wing key pair to receive team keys and one
 * composite key pair to sign. With a personal sync it is sealed by the personal
 * account key and kept in the personal store, so every machine of the same person
 * is the same member. Without one it lives on this machine, guarded like the
 * account key, and moves into the personal store once there is one.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { appendEvent } from "../bronze/events";
import { stateDir } from "../core/paths";
import type { BlobStore } from "../sync/blob-store";
import { SyncCryptoError, unwrapDataKey, wrapDataKey } from "../sync/crypto";
import { memberId } from "./log-rules";
import { type KeyPair, kemKeyPair, signingKeyPair } from "./pq";

type Key = Uint8Array<ArrayBuffer>;

export interface Identity {
  member: string;
  kem: KeyPair;
  signing: KeyPair;
}

export interface PublicIdentity {
  member: string;
  kemPublicKey: Uint8Array;
  signingPublicKey: Uint8Array;
}

const OBJECT = "team/identity";
const SEAL_ID = "team-identity/v1";

interface Stored {
  version: 1;
  kem: { sk: string; pk: string };
  signing: { sk: string; pk: string };
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const bytes = (text: string) => new Uint8Array(Buffer.from(text, "base64"));

function toStored(kem: KeyPair, signing: KeyPair): Stored {
  return {
    version: 1,
    kem: { sk: b64(kem.secretKey), pk: b64(kem.publicKey) },
    signing: { sk: b64(signing.secretKey), pk: b64(signing.publicKey) },
  };
}

function fromStored(stored: Stored): Identity {
  const signing = {
    secretKey: bytes(stored.signing.sk),
    publicKey: bytes(stored.signing.pk),
  };

  return {
    member: memberId(signing.publicKey),
    kem: { secretKey: bytes(stored.kem.sk), publicKey: bytes(stored.kem.pk) },
    signing,
  };
}

async function readIdentity(store: BlobStore, account: Key): Promise<Identity | null> {
  const sealed = await store.get(OBJECT);
  if (!sealed) return null;
  const plain = await unwrapDataKey(account, sealed, SEAL_ID);

  try {
    return fromStored(JSON.parse(new TextDecoder().decode(plain)) as Stored);
  } catch {
    throw new SyncCryptoError("tampered");
  }
}

const freshStored = () => toStored(kemKeyPair(), signingKeyPair());

/**
 * Puts `stored` in the personal store unless another machine won the race, whose
 * identity is then used.
 */
async function createIdentity(
  store: BlobStore,
  account: Key,
  stored: Stored,
  action: "created" | "moved to personal sync"
): Promise<Identity> {
  const plain = new TextEncoder().encode(JSON.stringify(stored));
  const created = await store.put(OBJECT, await wrapDataKey(account, plain, SEAL_ID), {
    ifAbsent: true,
  });
  const identity = await readIdentity(store, account);
  if (!identity) throw new SyncCryptoError("tampered");

  if (created) appendEvent("team_identity", { action, member: identity.member });

  return identity;
}

export class IdentityClashError extends Error {}

/**
 * This person's identity from the personal store, created there on first use. A
 * machine identity made before the personal sync moves in instead of a new one, so
 * the member stays the same; a store that already holds another one is refused.
 */
export async function memberIdentity(
  store: BlobStore,
  account: Key,
  home?: string
): Promise<Identity> {
  const held = await readIdentity(store, account);
  const local = home ? readMachineStored(home) : null;

  if (held && local && fromStored(local).member !== held.member)
    throw new IdentityClashError(
      `This machine's team identity (member ${fromStored(local).member}) differs from the one in your personal sync (member ${held.member}); remove ${machineFile(home as string)} to use the synced one`
    );

  if (held) return held;

  return local
    ? createIdentity(store, account, local, "moved to personal sync")
    : createIdentity(store, account, freshStored(), "created");
}

/**
 * Carries this person's identity, when the old personal store holds one, into a
 * new store sealed by a new account key, so a key rotation keeps the same member.
 */
export async function carryIdentity(
  from: { store: BlobStore; account: Key },
  to: { store: BlobStore; account: Key }
): Promise<string | null> {
  const held = await readIdentity(from.store, from.account);
  if (!held) return null;
  const moved = await createIdentity(
    to.store,
    to.account,
    toStored(held.kem, held.signing),
    "moved to personal sync"
  );
  if (moved.member !== held.member)
    throw new IdentityClashError(
      `The new store already holds another team identity (member ${moved.member})`
    );

  return moved.member;
}

const machineFile = (home: string) => resolve(stateDir(home), "team", "identity.json");

function readMachineStored(home: string): Stored | null {
  if (!existsSync(machineFile(home))) return null;

  try {
    return JSON.parse(readFileSync(machineFile(home), "utf-8")) as Stored;
  } catch {
    throw new SyncCryptoError("tampered");
  }
}

/** The identity of a machine with no personal sync, created on first use and readable by its owner only. */
export function machineIdentity(home: string): Identity {
  const held = readMachineStored(home);
  if (held) return fromStored(held);

  const stored = freshStored();
  mkdirSync(dirname(machineFile(home)), { recursive: true });
  writeFileSync(machineFile(home), JSON.stringify(stored), { mode: 0o600, flag: "wx" });
  const identity = fromStored(stored);
  appendEvent("team_identity", {
    action: "created on this machine",
    member: identity.member,
  });

  return identity;
}

export function publicIdentity(identity: Identity): PublicIdentity {
  return {
    member: identity.member,
    kemPublicKey: identity.kem.publicKey,
    signingPublicKey: identity.signing.publicKey,
  };
}
