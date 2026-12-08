import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type BlobStore, directoryStore } from "../src/sync/blob-store";
import {
  currentEpoch,
  epochKey,
  keyOutlivesReader,
  readers,
  startEpoch,
  wrapEpochKey,
} from "../src/team/epoch";
import type { Identity } from "../src/team/identity";
import {
  appendEntry,
  createTeam,
  memberRecord,
  readLog,
  type TeamLog,
} from "../src/team/log";
import { sealedCopy } from "../src/team/streams-state";
import { testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

let dir: string;
let store: BlobStore;
let owner: Identity;
let nora: Identity;
let sam: Identity;
let log: TeamLog;

beforeEach(async () => {
  dir = freshTestDir(import.meta.file);
  store = directoryStore(resolve(dir, "store"));
  [owner, nora, sam] = testIdentities(3);
  log = await readLog(store, await createTeam(store, "ac", owner));
});

const add = async (who: Identity, role: string) => {
  log = await appendEntry(store, log, owner, {
    kind: "add",
    member: memberRecord(who),
    role,
  });
};
const wrapOf = (eid: string, who: Identity) => `epoch/${eid}/to/${who.member}`;

describe("team keys", () => {
  test("a team without a key says so, and nobody's key has outlived them", () => {
    expect(() => currentEpoch(log)).toThrow("The team has no key yet");
    expect(keyOutlivesReader(log)).toBe(false);
  });

  test("a new key is wrapped to each reader, kept for repair, and opens only for them", async () => {
    await add(nora, "reader");
    await add(sam, "writer");
    const home = resolve(dir, "home");
    log = await startEpoch(store, log, owner, home);
    const epoch = currentEpoch(log);

    expect(readers(log).map((m) => m.member)).toEqual([
      owner.member,
      nora.member,
      sam.member,
    ]);
    const kept = sealedCopy(home, log.team, wrapOf(epoch.eid, nora));
    expect(readFileSync(kept)).toEqual(
      Buffer.from((await store.get(wrapOf(epoch.eid, nora))) as Uint8Array)
    );

    const noraKey = await epochKey(store, log, nora, epoch);
    expect(noraKey).toHaveLength(32);
    expect(await epochKey(store, log, sam, epoch)).toEqual(noraKey);

    const noraHome = resolve(dir, "nora-home");
    await epochKey(store, log, nora, epoch, noraHome);
    expect(existsSync(sealedCopy(noraHome, log.team, wrapOf(epoch.eid, nora)))).toBe(
      true
    );
    expect(existsSync(sealedCopy(noraHome, log.team, wrapOf(epoch.eid, sam)))).toBe(
      false
    );
  });

  test("a missing, damaged or swapped wrap is refused by name", async () => {
    await add(nora, "reader");
    log = await startEpoch(store, log, owner);
    const epoch = currentEpoch(log);
    const [stranger] = testIdentities(1);

    await expect(epochKey(store, log, stranger, epoch)).rejects.toThrow(
      `no copy of team key ${epoch.eid} was wrapped to you`
    );
    await store.put(wrapOf(epoch.eid, nora), new TextEncoder().encode("{broken"));
    await expect(epochKey(store, log, nora, epoch)).rejects.toThrow(
      `your wrap of team key ${epoch.eid} is damaged`
    );
    const other = crypto.getRandomValues(new Uint8Array(32));
    await wrapEpochKey(store, log, epoch.eid, other, [memberRecord(nora) as never]);
    await expect(epochKey(store, log, nora, epoch)).rejects.toThrow(
      `your copy of team key ${epoch.eid} does not match the log`
    );
  });

  test("a key outlives a reader only when read was taken after it began", async () => {
    await add(nora, "reader");
    await add(sam, "writer");
    log = await startEpoch(store, log, owner);

    log = await appendEntry(store, log, owner, {
      kind: "role",
      member: sam.member,
      role: "reader",
    });
    expect(keyOutlivesReader(log)).toBe(false);
    log = await appendEntry(store, log, owner, { kind: "remove", member: nora.member });
    expect(keyOutlivesReader(log)).toBe(true);
    log = await startEpoch(store, log, owner);
    expect(keyOutlivesReader(log)).toBe(false);
  });
});
