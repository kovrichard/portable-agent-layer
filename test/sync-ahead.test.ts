import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { atMost, fetchAhead } from "../src/sync/ahead";
import { type BlobStore, directoryStore } from "../src/sync/blob-store";
import { randomKey } from "../src/sync/crypto";
import { s3Store } from "../src/sync/s3-store";
import { syncOnce } from "../src/sync/sync";
import { fakeS3 } from "./lib/fake-s3";
import { freshTestDir } from "./lib/test-home";

const pause = (ms: number) => Bun.sleep(ms);

describe("fetchAhead", () => {
  test("takes results in the order given when later ones arrive first", async () => {
    const taken: number[] = [];
    await fetchAhead(
      [30, 20, 10, 0],
      async (ms) => {
        await pause(ms);

        return ms;
      },
      async (_, fetched) => {
        taken.push(await fetched);
      }
    );

    expect(taken).toEqual([30, 20, 10, 0]);
  });

  test("starts only as many fetches as it may run ahead of the one being taken", async () => {
    const started: number[] = [];
    const startedAtTake: number[] = [];
    await fetchAhead(
      [0, 1, 2, 3, 4],
      async (n) => started.push(n),
      async () => {
        startedAtTake.push(started.length);
      },
      2
    );

    expect(startedAtTake).toEqual([2, 3, 4, 5, 5]);
  });

  test("a failed fetch fails where it is taken, after the ones before it", async () => {
    const taken: string[] = [];
    const run = fetchAhead(
      ["slow", "broken"],
      async (name) => {
        if (name === "broken") throw new Error("broken");
        await pause(5);

        return name;
      },
      async (_, fetched) => {
        taken.push(await fetched);
      }
    );

    await expect(run).rejects.toThrow("broken");
    expect(taken).toEqual(["slow"]);
  });
});

describe("atMost", () => {
  test("never runs more than the limit at once, and a failure frees its place", async () => {
    const inTurn = atMost(2);
    let running = 0;
    let most = 0;
    const work = (n: number) =>
      inTurn(async () => {
        running++;
        most = Math.max(most, running);
        await pause(1);
        running--;

        if (n === 0) throw new Error("first fails");

        return n;
      });
    const settled = await Promise.allSettled([0, 1, 2, 3, 4].map(work));

    expect(most).toBe(2);
    expect(settled.map((s) => s.status)).toEqual([
      "rejected",
      "fulfilled",
      "fulfilled",
      "fulfilled",
      "fulfilled",
    ]);
  });

  test("the S3 store sends at most 16 downloads at a time", async () => {
    const server = fakeS3("bucket");
    const store = s3Store(
      { bucket: "bucket", prefix: "", endpoint: server.endpoint },
      { accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret" }
    );
    const names = Array.from({ length: 40 }, (_, i) => `n${i}`);

    for (const name of names) server.objects.set(name, new TextEncoder().encode(name));
    server.hold(5);
    const found = await Promise.all(names.map((name) => store.get(name)));

    expect(found.map((data) => new TextDecoder().decode(data ?? undefined))).toEqual(
      names
    );
    expect(server.mostAtOnce()).toBe(16);
  });
});

const EVENTS = "records/bronze/events/2026-10.jsonl";

describe("a join from a store many machines wrote to", () => {
  let dir: string;
  let account: Uint8Array<ArrayBuffer>;

  beforeEach(() => {
    dir = freshTestDir(import.meta.file);
    account = randomKey();
  });

  const write = (machine: string, path: string, text: string) => {
    const file = resolve(dir, machine, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };

  const sync = (machine: string, store: BlobStore) => {
    process.env.PAL_HOME = resolve(dir, machine);

    return syncOnce({ store, account, home: resolve(dir, machine), machine });
  };

  async function storeWrittenBy(machines: string[]): Promise<BlobStore> {
    const store = directoryStore(resolve(dir, "bucket"));

    for (const machine of machines) {
      write(machine, EVENTS, `{"id":"${machine}-1","type":"turn"}\n`);
      write(machine, `telos/${machine}.md`, machine);
      await sync(machine, store);
    }

    return store;
  }

  /** Each download takes a little less time than the one before, so they finish in reverse. */
  function reversed(store: BlobStore, seen: string[]): BlobStore {
    return {
      ...store,
      get: async (name) => {
        seen.push(name);
        await pause(Math.max(0, 20 - seen.length));

        return store.get(name);
      },
    };
  }

  test("writes the same bytes whichever download finishes first", async () => {
    const store = await storeWrittenBy(["m1", "m2", "m3", "m4"]);
    const readOnly = { ...store, put: async () => true };
    await sync("plain", readOnly);
    await sync("shuffled", reversed(readOnly, []));
    const ownLinesLeftOut = (machine: string) =>
      readFileSync(resolve(dir, machine, EVENTS), "utf-8");

    expect(ownLinesLeftOut("shuffled")).toBe(ownLinesLeftOut("plain"));
    expect(ownLinesLeftOut("plain").match(/"id":"m\d-1"/g)).toHaveLength(4);
  });

  test("downloads nothing twice", async () => {
    const store = await storeWrittenBy(["m1", "m2", "m3"]);
    const seen: string[] = [];
    await sync("new", reversed(store, seen));
    const shared = seen.filter((name) => !name.startsWith("key/"));

    expect(shared.length).toBeGreaterThan(0);
    expect(shared).toEqual([...new Set(shared)]);
  });

  test("a missing segment refuses its own file and no other", async () => {
    const store = await storeWrittenBy(["m1", "m2", "m3"]);
    const lossy: BlobStore = {
      ...store,
      get: async (name) => (name.startsWith("seg/m2/") ? null : store.get(name)),
    };
    const result = await sync("new", lossy);
    const events = readFileSync(resolve(dir, "new", EVENTS), "utf-8");

    expect(result.refused.length).toBeGreaterThan(0);
    expect(result.refused.every((r) => /^m2\/.*: missing$/.test(r))).toBe(true);
    expect(events).toContain("m1-1");
    expect(events).toContain("m3-1");
    expect(events).not.toContain("m2-1");
  });
});
