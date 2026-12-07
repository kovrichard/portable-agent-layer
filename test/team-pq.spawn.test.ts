import { beforeAll, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import {
  callCrypto,
  cryptoBinary,
  decapsulate,
  encapsulateTo,
  kemKeyPair,
  sign,
  signingKeyPair,
  verifyAll,
} from "../src/team/pq";
import { freshTestDir } from "./lib/test-home";

const CRATE = resolve(import.meta.dir, "../crates/pal-crypto");

beforeAll(() => {
  const build = Bun.spawnSync(["cargo", "build", "--release", "--locked"], {
    cwd: CRATE,
    stderr: "pipe",
  });
  if (build.exitCode !== 0) throw new Error(build.stderr.toString());
}, 600_000);

describe("key encapsulation", () => {
  test("every member's ciphertext opens to its own shared secret", () => {
    const members = [kemKeyPair(), kemKeyPair(), kemKeyPair()];
    const wrapped = encapsulateTo(members.map((m) => m.publicKey));

    expect(wrapped).toHaveLength(3);
    expect(
      new Set(wrapped.map((w) => Buffer.from(w.sharedSecret).toString("hex"))).size
    ).toBe(3);
    members.forEach((member, i) => {
      expect(decapsulate(member.secretKey, wrapped[i].ciphertext)).toEqual(
        wrapped[i].sharedSecret
      );
    });
    expect(decapsulate(members[1].secretKey, wrapped[0].ciphertext)).not.toEqual(
      wrapped[0].sharedSecret
    );
  });

  test("250 members are wrapped in one spawn, well under a second", () => {
    const pk = kemKeyPair().publicKey;
    const started = performance.now();
    const wrapped = encapsulateTo(Array.from({ length: 250 }, () => pk));

    expect(wrapped).toHaveLength(250);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("composite signatures", () => {
  test("verify only for the same key, context and message", () => {
    const signer = signingKeyPair();
    const message = new TextEncoder().encode("add member m1");
    const signature = sign(signer.secretKey, "log", message);
    const item = { publicKey: signer.publicKey, context: "log", message, signature };
    const tampered = new Uint8Array(signature);
    tampered[100] ^= 1;

    expect(
      verifyAll([
        item,
        { ...item, context: "manifest" },
        { ...item, message: new TextEncoder().encode("add member m2") },
        { ...item, publicKey: signingKeyPair().publicKey },
        { ...item, signature: tampered },
      ])
    ).toEqual([true, false, false, false, false]);
  });
});

describe("failures", () => {
  test("a refused request throws with the binary's reason", () => {
    expect(() => decapsulate(new Uint8Array(31), new Uint8Array(1120))).toThrow(
      "pal-crypto: sk must be 32 bytes"
    );
    expect(callCrypto([])).toEqual([]);
  });

  test("a missing binary says how to get one", () => {
    const empty = freshTestDir(import.meta.file);
    process.env.PAL_CRYPTO_BIN = resolve(empty, "none");
    process.env.PAL_PKG = empty;

    expect(() => cryptoBinary()).toThrow(/build it with `cargo build --release`/);
  });
});
