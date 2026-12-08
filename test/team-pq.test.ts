import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { sha3_256 } from "@noble/hashes/sha3.js";
import { ml_kem768_x25519 as xwing } from "@noble/post-quantum/hybrid.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import {
  decapsulate,
  encapsulateTo,
  kemKeyPair,
  sign,
  signingKeyPair,
  verifyAll,
} from "../src/team/pq";

const VECTORS = resolve(import.meta.dir, "fixtures/team-pq");
const hex = (s?: string | null) => new Uint8Array(Buffer.from(s ?? "", "hex"));
const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const utf8 = (s: string) => new TextEncoder().encode(s);
const load = async (name: string) =>
  JSON.parse(await Bun.file(resolve(VECTORS, name)).text());

const SK = new Uint8Array(32).fill(7);
const RND = new Uint8Array(32).fill(9);

interface WycheproofTest {
  tcId: number;
  msg: string;
  ctx?: string;
  sig?: string;
  result: string;
  randomized?: boolean;
}

interface WycheproofGroup {
  privateSeed?: string;
  publicKey?: string;
  tests: WycheproofTest[];
}

/** A valid vector signs to its signature (a randomized one verifies); an invalid one is refused. */
function expectSigned(
  key: { secretKey: Uint8Array; publicKey: Uint8Array },
  t: WycheproofTest
) {
  const options = { context: hex(t.ctx) };
  const signing = () =>
    ml_dsa65.sign(hex(t.msg), key.secretKey, { ...options, extraEntropy: false });

  if (t.result !== "valid") expect(signing, `tcId ${t.tcId}`).toThrow();
  else if (t.randomized)
    expect(ml_dsa65.verify(hex(t.sig), hex(t.msg), key.publicKey, options)).toBe(true);
  else expect(toHex(signing()), `tcId ${t.tcId}`).toBe(t.sig as string);
}

describe("known answers", () => {
  test("X-Wing matches every vector of draft-connolly-cfrg-xwing-kem-11 Appendix C", async () => {
    const vectors = await load("xwing-draft-11.json");
    expect(vectors).toHaveLength(3);

    for (const v of vectors) {
      const { publicKey, secretKey } = xwing.keygen(hex(v.seed));
      expect(toHex(publicKey)).toBe(v.pk);
      const { cipherText, sharedSecret } = xwing.encapsulate(publicKey, hex(v.eseed));
      expect(toHex(cipherText)).toBe(v.ct);
      expect(toHex(sharedSecret)).toBe(v.ss);
      expect(toHex(decapsulate(secretKey, cipherText))).toBe(v.ss);
    }
  });

  test("ML-DSA-65 signs every Wycheproof vector deterministically", async () => {
    const file = await load("mldsa_65_sign_seed_test.json");
    let checked = 0;

    for (const group of file.testGroups as WycheproofGroup[]) {
      const seed = hex(group.privateSeed);
      if (seed.length !== 32) {
        expect(group.tests.every((t) => t.result === "invalid")).toBe(true);
        checked += group.tests.length;
        continue;
      }

      const key = ml_dsa65.keygen(seed);
      expect(toHex(key.publicKey)).toBe(group.publicKey as string);

      for (const t of group.tests) expectSigned(key, t);
      checked += group.tests.length;
    }

    // 2026-12-07: the 17 external-mu vectors are dropped from the file; PAL never signs a precomputed mu
    expect(checked).toBe(88);
  });

  test("ML-DSA-65 verifies every Wycheproof vector", async () => {
    const file = await load("mldsa_65_verify_test.json");
    let checked = 0;

    for (const group of file.testGroups as WycheproofGroup[]) {
      for (const t of group.tests) {
        const verdict = () => {
          try {
            return ml_dsa65.verify(hex(t.sig), hex(t.msg), hex(group.publicKey), {
              context: hex(t.ctx),
            });
          } catch {
            return false;
          }
        };
        expect(verdict(), `tcId ${t.tcId}`).toBe(t.result === "valid");
        checked += 1;
      }
    }

    expect(checked).toBe(210);
  });
});

describe("key encapsulation", () => {
  test("every member's ciphertext opens to its own shared secret", () => {
    const members = [kemKeyPair(), kemKeyPair(), kemKeyPair()];
    const wrapped = encapsulateTo(members.map((m) => m.publicKey));

    expect(wrapped).toHaveLength(3);
    expect(new Set(wrapped.map((w) => toHex(w.sharedSecret))).size).toBe(3);
    members.forEach((member, i) => {
      expect(decapsulate(member.secretKey, wrapped[i].ciphertext)).toEqual(
        wrapped[i].sharedSecret
      );
    });
    expect(decapsulate(members[1].secretKey, wrapped[0].ciphertext)).not.toEqual(
      wrapped[0].sharedSecret
    );
  });

  test("250 members are wrapped well under a second", () => {
    const pk = kemKeyPair().publicKey;
    const started = performance.now();
    const wrapped = encapsulateTo(Array.from({ length: 250 }, () => pk));

    expect(wrapped).toHaveLength(250);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("composite signatures", () => {
  const signer = signingKeyPair(SK);
  const message = utf8("add member m1");
  const signature = sign(SK, "log", message);
  const item = { publicKey: signer.publicKey, context: "log", message, signature };

  test("verify only for the same key, context and message", () => {
    expect(signer.publicKey).toHaveLength(1985);
    expect(signature).toHaveLength(3374);
    expect(
      verifyAll([
        item,
        { ...item, context: "manifest" },
        { ...item, message: utf8("add member m2") },
        { ...item, publicKey: signingKeyPair().publicKey },
      ])
    ).toEqual([true, false, false, false]);
  });

  test("breaking either half breaks the signature", () => {
    const broken = [1, 64, 65, signature.length - 1].map((index) => {
      const copy = new Uint8Array(signature);
      copy[index] ^= 1;

      return { ...item, signature: copy };
    });

    expect(verifyAll(broken)).toEqual([false, false, false, false]);
  });

  test("a wrong version, a wrong length or an over-long context is refused", () => {
    const wrongVersion = new Uint8Array(signature);
    wrongVersion[0] = 2;
    const wrongKeyVersion = new Uint8Array(signer.publicKey);
    wrongKeyVersion[0] = 2;

    expect(
      verifyAll([
        { ...item, signature: wrongVersion },
        { ...item, signature: signature.slice(0, 10) },
        { ...item, publicKey: wrongKeyVersion },
        { ...item, publicKey: signer.publicKey.slice(0, 10) },
        { ...item, context: "x".repeat(256) },
      ])
    ).toEqual([false, false, false, false, false]);
    expect(() => sign(SK, "x".repeat(256), message)).toThrow("at most 255 bytes");
  });

  test("a small-order Ed25519 key is refused even beside a valid ML-DSA half", () => {
    const identity = new Uint8Array(32);
    identity[0] = 1;
    const weakKey = new Uint8Array(signer.publicKey);
    weakKey.set(identity, 1);
    const forged = new Uint8Array(signature);
    forged.set(identity, 1);
    forged.fill(0, 33, 65);

    expect(
      verifyAll([
        { ...item, publicKey: weakKey, signature: forged },
        { ...item, publicKey: weakKey, signature: forged, message: utf8("any other") },
      ])
    ).toEqual([false, false]);
  });

  test("a malformed key in a batch answers false and the rest still verify", () => {
    expect(verifyAll([{ ...item, publicKey: new Uint8Array(7).fill(1) }, item])).toEqual([
      false,
      true,
    ]);
  });

  test("the wire format is the one the Rust pal-crypto wrote, so earlier identities still sign", () => {
    expect(toHex(sha3_256(signer.publicKey))).toBe(
      "2d8bf1f64520d1066e5a0f48ec8d5132a8c7e88a92a9e167f7d364b65dcb9d95"
    );
    expect(toHex(sha3_256(sign(SK, "ctx", utf8("msg"), RND)))).toBe(
      "34935384a66d808029706eded8905c040c152394ceb9207382bb7868a191ede8"
    );
  });
});
