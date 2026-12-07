import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { directoryStore } from "../src/sync/blob-store";
import { randomKey } from "../src/sync/crypto";
import { memberIdentity, publicIdentity } from "../src/team/identity";
import { memberId } from "../src/team/log-rules";
import { decapsulate, encapsulateTo, sign, verifyAll } from "../src/team/pq";
import { usePalCrypto } from "./lib/pal-crypto";
import { freshTestDir } from "./lib/test-home";

usePalCrypto();

let storeDir: string;

beforeEach(() => {
  const dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(dir, "home");
  reload();
  storeDir = resolve(dir, "store");
});

describe("a person's team identity", () => {
  test("is created once and is the same on the person's second machine", async () => {
    const account = randomKey();
    const laptop = await memberIdentity(directoryStore(storeDir), account);
    const desktop = await memberIdentity(directoryStore(storeDir), account);

    expect(desktop).toEqual(laptop);
    expect(laptop.member).toBe(memberId(laptop.signing.publicKey));
    expect(laptop.member).toMatch(/^[0-9a-f]{32}$/);
    expect(eventsSince("team_identity", new Date(0)).map((e) => e.member)).toEqual([
      laptop.member,
    ]);
  });

  test("two machines racing to create it end up with one", async () => {
    const account = randomKey();
    const [a, b] = await Promise.all([
      memberIdentity(directoryStore(storeDir), account),
      memberIdentity(directoryStore(storeDir), account),
    ]);

    expect(a.member).toBe(b.member);
    expect(eventsSince("team_identity", new Date(0))).toHaveLength(1);
  });

  test("its keys work: it receives a wrapped key and its signatures verify", async () => {
    const me = await memberIdentity(directoryStore(storeDir), randomKey());
    const [wrapped] = encapsulateTo([publicIdentity(me).kemPublicKey]);
    const message = new TextEncoder().encode("hello team");

    expect(decapsulate(me.kem.secretKey, wrapped.ciphertext)).toEqual(
      wrapped.sharedSecret
    );
    expect(
      verifyAll([
        {
          publicKey: me.signing.publicKey,
          context: "test",
          message,
          signature: sign(me.signing.secretKey, "test", message),
        },
      ])
    ).toEqual([true]);
  });

  test("a malformed key or an item that errs in a batch is false, and the valid ones still verify", async () => {
    const me = await memberIdentity(directoryStore(storeDir), randomKey());
    const message = new TextEncoder().encode("signed");
    const valid = {
      publicKey: me.signing.publicKey,
      context: "test",
      message,
      signature: sign(me.signing.secretKey, "test", message),
    };

    expect(
      verifyAll([
        { ...valid, publicKey: new Uint8Array(7) },
        { ...valid, context: "c".repeat(300) },
        valid,
      ])
    ).toEqual([false, false, true]);
  });

  test("the store holds only ciphertext, which another account cannot open", async () => {
    const store = directoryStore(storeDir);
    const me = await memberIdentity(store, randomKey());
    const sealed = Buffer.from((await store.get("team/identity")) as Uint8Array);

    expect(sealed.includes(Buffer.from(me.signing.secretKey))).toBe(false);
    expect(sealed.toString("latin1")).not.toContain(
      Buffer.from(me.kem.secretKey).toString("base64")
    );
    await expect(memberIdentity(store, randomKey())).rejects.toThrow("tampered");
  });
});
