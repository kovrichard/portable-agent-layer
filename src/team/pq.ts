/**
 * Post-quantum primitives for team memory: X-Wing KEM and Ed25519 + ML-DSA-65
 * composite signatures, a signature valid only when both halves verify.
 */

import { ed25519 } from "@noble/curves/ed25519.js";
import { shake256 } from "@noble/hashes/sha3.js";
import { ml_kem768_x25519 as xwing } from "@noble/post-quantum/hybrid.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

export interface KeyPair {
  secretKey: Uint8Array;
  publicKey: Uint8Array;
}

export interface Encapsulation {
  ciphertext: Uint8Array;
  sharedSecret: Uint8Array;
}

export interface SignedMessage {
  publicKey: Uint8Array;
  context: string;
  message: Uint8Array;
  signature: Uint8Array;
}

const VERSION = 1;
const SEED_LABEL = "PAL-composite-sig-v1-keygen";
const MESSAGE_LABEL = "PAL-composite-sig-v1";
const ED25519_KEY_BYTES = 32;
const ED25519_SIGNATURE_BYTES = 64;
const MAX_CONTEXT_BYTES = 255;

const utf8 = (text: string) => new TextEncoder().encode(text);
const concat = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

export function kemKeyPair(): KeyPair {
  const { secretKey, publicKey } = xwing.keygen();

  return { secretKey, publicKey };
}

/** One fresh shared secret per public key. */
export function encapsulateTo(publicKeys: Uint8Array[]): Encapsulation[] {
  return publicKeys.map((publicKey) => {
    const { cipherText, sharedSecret } = xwing.encapsulate(publicKey);

    return { ciphertext: cipherText, sharedSecret };
  });
}

export function decapsulate(secretKey: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  return xwing.decapsulate(ciphertext, secretKey);
}

/** Both halves' keys from one 32-byte secret, so the secret is all an identity stores. */
function expand(secretKey: Uint8Array) {
  const seeds = shake256(concat(utf8(SEED_LABEL), secretKey), { dkLen: 64 });
  const ed25519Secret = seeds.slice(0, 32);

  return {
    ed25519Secret,
    ed25519Public: ed25519.getPublicKey(ed25519Secret),
    mldsa: ml_dsa65.keygen(seeds.slice(32)),
  };
}

export function signingKeyPair(
  secretKey = crypto.getRandomValues(new Uint8Array(32))
): KeyPair {
  const keys = expand(secretKey);

  return {
    secretKey,
    publicKey: concat(Uint8Array.of(VERSION), keys.ed25519Public, keys.mldsa.publicKey),
  };
}

function contextBytes(context: string): Uint8Array {
  const bytes = utf8(context);
  if (bytes.length > MAX_CONTEXT_BYTES)
    throw new Error(`context must be at most ${MAX_CONTEXT_BYTES} bytes`);

  return bytes;
}

/** What Ed25519 signs: the label and the context bind it to this scheme and purpose. */
const ed25519Message = (context: Uint8Array, message: Uint8Array) =>
  concat(utf8(MESSAGE_LABEL), Uint8Array.of(context.length), context, message);

/** `context` separates purposes (a log entry, a manifest) so a signature for one is never valid for another. */
export function sign(
  secretKey: Uint8Array,
  context: string,
  message: Uint8Array,
  extraEntropy?: Uint8Array
): Uint8Array {
  const ctx = contextBytes(context);
  const keys = expand(secretKey);

  return concat(
    Uint8Array.of(VERSION),
    ed25519.sign(ed25519Message(ctx, message), keys.ed25519Secret),
    ml_dsa65.sign(message, keys.mldsa.secretKey, { context: ctx, extraEntropy })
  );
}

/** The two halves after the version byte, or undefined when the version is wrong. */
function halves(bytes: Uint8Array, ed25519Bytes: number) {
  if (bytes[0] !== VERSION) return undefined;

  return [bytes.subarray(1, 1 + ed25519Bytes), bytes.subarray(1 + ed25519Bytes)];
}

/** Ed25519 is checked strictly: small-order keys and non-canonical points are refused. */
function verifyOne(item: SignedMessage): boolean {
  const key = halves(item.publicKey, ED25519_KEY_BYTES);
  const sig = halves(item.signature, ED25519_SIGNATURE_BYTES);
  if (!key || !sig) return false;

  try {
    const ctx = contextBytes(item.context);

    return (
      ed25519.verify(sig[0], ed25519Message(ctx, item.message), key[0], {
        zip215: false,
      }) && ml_dsa65.verify(sig[1], item.message, key[1], { context: ctx })
    );
  } catch {
    return false;
  }
}

/** True only where both halves verify; a malformed item is false without failing the rest. */
export function verifyAll(items: SignedMessage[]): boolean[] {
  return items.map(verifyOne);
}
