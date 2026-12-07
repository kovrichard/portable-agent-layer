/**
 * Post-quantum primitives for team memory, answered by the pal-crypto binary
 * (crates/pal-crypto): X-Wing KEM and Ed25519 + ML-DSA-65 composite signatures.
 * One spawn answers a whole batch, so wrapping a key to every member costs one start.
 */

import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { palPkg } from "../core/paths";

export interface KeyPair {
  secretKey: Uint8Array;
  publicKey: Uint8Array;
}

export interface Encapsulation {
  ciphertext: Uint8Array;
  sharedSecret: Uint8Array;
}

type Request = Record<string, string>;
type Response = Record<string, unknown>;

const BINARY = process.platform === "win32" ? "pal-crypto.exe" : "pal-crypto";

function isMuslLinux(): boolean {
  if (process.platform !== "linux") return false;
  const report = process.report?.getReport() as {
    header?: { glibcVersionRuntime?: string };
  };

  return !report?.header?.glibcVersionRuntime;
}

/** The npm package that carries this platform's binary, as klint names its own. */
function nativePackage(): string {
  const musl = isMuslLinux() ? "-musl" : "";

  return `@konvert7/pal-crypto-${process.platform}-${process.arch}${musl}`;
}

function installedBinary(): string | undefined {
  try {
    const manifest = createRequire(import.meta.url).resolve(
      `${nativePackage()}/package.json`
    );

    return join(dirname(manifest), "bin", BINARY);
  } catch {
    return undefined;
  }
}

/** Where the binary is: PAL_CRYPTO_BIN, the platform package, then a repo build. */
export function cryptoBinary(): string {
  const candidates = [
    process.env.PAL_CRYPTO_BIN,
    installedBinary(),
    join(palPkg(), "crates", "pal-crypto", "target", "release", BINARY),
  ];
  const found = candidates.find((path): path is string => !!path && existsSync(path));
  if (found) return found;

  throw new Error(
    `Team memory needs the pal-crypto binary: install ${nativePackage()}, ` +
      "or build it with `cargo build --release` in crates/pal-crypto."
  );
}

function parseOutput(stdout: string): Response {
  try {
    return JSON.parse(stdout) as Response;
  } catch {
    throw new Error(
      `pal-crypto answered something that is not JSON: ${stdout.slice(0, 80)}`
    );
  }
}

/** One answer per request, in order; a request that failed answers with its error. */
function answers(requests: Request[]): Response[] {
  if (requests.length === 0) return [];
  const run = Bun.spawnSync([cryptoBinary()], {
    stdin: new TextEncoder().encode(JSON.stringify({ batch: requests })),
  });
  if (run.exitCode !== 0) {
    throw new Error(`pal-crypto failed: ${run.stderr.toString().trim()}`);
  }

  return (parseOutput(run.stdout.toString()).results ?? []) as Response[];
}

/** Answers every request in order; one failed request throws with its error. */
export function callCrypto(requests: Request[]): Response[] {
  const results = answers(requests);
  const failed = results.find((r) => typeof r.error === "string");
  if (failed) throw new Error(`pal-crypto: ${failed.error}`);

  return results;
}

const encode = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const decode = (value: unknown) => new Uint8Array(Buffer.from(String(value), "base64"));

const keyPair = (r: Response): KeyPair => ({
  secretKey: decode(r.sk),
  publicKey: decode(r.pk),
});

export function kemKeyPair(): KeyPair {
  return keyPair(callCrypto([{ op: "kem-keygen" }])[0]);
}

export function signingKeyPair(): KeyPair {
  return keyPair(callCrypto([{ op: "sig-keygen" }])[0]);
}

/** One fresh shared secret per public key, in one spawn. */
export function encapsulateTo(publicKeys: Uint8Array[]): Encapsulation[] {
  const requests = publicKeys.map((pk) => ({ op: "kem-encap", pk: encode(pk) }));

  return callCrypto(requests).map((r) => ({
    ciphertext: decode(r.ct),
    sharedSecret: decode(r.ss),
  }));
}

export function decapsulate(secretKey: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  const [r] = callCrypto([
    { op: "kem-decap", sk: encode(secretKey), ct: encode(ciphertext) },
  ]);

  return decode(r.ss);
}

/** `context` separates purposes (a log entry, a manifest) so a signature for one is never valid for another. */
export function sign(
  secretKey: Uint8Array,
  context: string,
  message: Uint8Array
): Uint8Array {
  const [r] = callCrypto([
    {
      op: "sign",
      sk: encode(secretKey),
      ctx: encode(Buffer.from(context)),
      msg: encode(message),
    },
  ]);

  return decode(r.sig);
}

export interface SignedMessage {
  publicKey: Uint8Array;
  context: string;
  message: Uint8Array;
  signature: Uint8Array;
}

/** Verifies many signatures in one spawn; true only where both halves verify, and an item that errs is false without failing the rest. */
export function verifyAll(items: SignedMessage[]): boolean[] {
  const requests = items.map((item) => ({
    op: "verify",
    pk: encode(item.publicKey),
    ctx: encode(Buffer.from(item.context)),
    msg: encode(item.message),
    sig: encode(item.signature),
  }));

  return answers(requests).map((r) => r.ok === true);
}
