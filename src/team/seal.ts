/**
 * Symmetric sealing for team memory: HKDF-SHA-384 to derive a key for one
 * purpose and place, AES-256-GCM to seal under it with that place as AAD.
 */

const NONCE_BYTES = 12;
const encoder = new TextEncoder();

class SealError extends Error {}

type Bytes = Uint8Array<ArrayBuffer>;

export async function deriveKey(
  secret: Bytes,
  salt: string,
  info: string
): Promise<Bytes> {
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-384",
      salt: encoder.encode(salt),
      info: encoder.encode(info),
    },
    base,
    256
  );

  return new Uint8Array(bits);
}

const aesKey = (raw: Bytes) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

export async function seal(key: Bytes, plaintext: Bytes, aad: string): Promise<Bytes> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: encoder.encode(aad) },
    await aesKey(key),
    plaintext
  );
  const out = new Uint8Array(NONCE_BYTES + sealed.byteLength);
  out.set(nonce);
  out.set(new Uint8Array(sealed), NONCE_BYTES);

  return out;
}

export async function open(key: Bytes, blob: Bytes, aad: string): Promise<Bytes> {
  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: blob.subarray(0, NONCE_BYTES),
        additionalData: encoder.encode(aad),
      },
      await aesKey(key),
      blob.subarray(NONCE_BYTES)
    );

    return new Uint8Array(plain);
  } catch {
    throw new SealError(`could not open ${aad}`);
  }
}

export const sha384Hex = (bytes: Uint8Array) =>
  new Bun.CryptoHasher("sha384").update(bytes).digest("hex");
