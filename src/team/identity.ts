/**
 * A person's team identity: one X-Wing key pair to receive team keys and one
 * composite key pair to sign. It is sealed by the personal account key and kept
 * in the personal store, so every machine of the same person is the same member.
 */

import { appendEvent } from "../bronze/events";
import type { BlobStore } from "../sync/blob-store";
import { SyncCryptoError, unwrapDataKey, wrapDataKey } from "../sync/crypto";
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

/** A member's id: the first 16 bytes of SHA-256 over its signing public key, in hex. */
export function memberId(signingPublicKey: Uint8Array): string {
  return new Bun.CryptoHasher("sha256")
    .update(signingPublicKey)
    .digest("hex")
    .slice(0, 32);
}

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

/** Creates the identity unless another machine won the race, whose identity is then used. */
async function createIdentity(store: BlobStore, account: Key): Promise<Identity> {
  const plain = new TextEncoder().encode(
    JSON.stringify(toStored(kemKeyPair(), signingKeyPair()))
  );
  const created = await store.put(OBJECT, await wrapDataKey(account, plain, SEAL_ID), {
    ifAbsent: true,
  });
  const identity = await readIdentity(store, account);
  if (!identity) throw new SyncCryptoError("tampered");

  if (created)
    appendEvent("team_identity", { action: "created", member: identity.member });

  return identity;
}

/** This person's identity, read from the personal store or created there on first use. */
export async function memberIdentity(store: BlobStore, account: Key): Promise<Identity> {
  return (await readIdentity(store, account)) ?? createIdentity(store, account);
}

export function publicIdentity(identity: Identity): PublicIdentity {
  return {
    member: identity.member,
    kemPublicKey: identity.kem.publicKey,
    signingPublicKey: identity.signing.publicKey,
  };
}
