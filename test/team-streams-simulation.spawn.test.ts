/**
 * Property simulation of team streams (plan T6): writers on several machines
 * append and sync in random order while an operator deletes random segments.
 * Invariants: once every machine has repaired and synced, each one holds every
 * event written, exactly once, and no segment number is reused.
 */

import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { type BlobStore, directoryStore } from "../src/sync/blob-store";
import { epochKey, startEpoch, wrapEpochKey } from "../src/team/epoch";
import {
  appendEntry,
  createTeam,
  memberRecord,
  readLog,
  type TeamLog,
} from "../src/team/log";
import { repairTeam } from "../src/team/repair";
import { syncStreams, type TeamContext } from "../src/team/streams";
import { appendTeamEvent } from "../src/team/team-bronze";
import { usePalCrypto } from "./lib/pal-crypto";
import { removeOnceReleased } from "./lib/remove-once-released";
import { teamEvents, testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

usePalCrypto();

const SEEDS = [11, 12, 13];
const STEPS = 30;

function prng(seed: number) {
  let a = seed;

  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function teamOfWriters(
  store: BlobStore,
  people: ReturnType<typeof testIdentities>
) {
  const [owner, ...others] = people;
  let log = await startEpoch(
    store,
    await readLog(store, await createTeam(store, "sim", owner)),
    owner
  );

  for (const who of others) {
    log = await appendEntry(store, log, owner, {
      kind: "add",
      member: memberRecord(who),
      role: "writer",
    });
    const key = await epochKey(store, log, owner, log.state.epochs[0]);
    await wrapEpochKey(store, log, log.state.epochs[0].eid, key, [memberRecord(who)]);
  }

  return log;
}

async function deleteRandomSegment(store: BlobStore, root: string, random: () => number) {
  const segments = (await store.list("seg/")).filter((n) => !n.endsWith("/manifest"));
  if (segments.length === 0) return;

  removeOnceReleased(
    resolve(root, ...segments[Math.floor(random() * segments.length)].split("/"))
  );
}

/** Every machine syncs, then repairs what it holds, then syncs again. */
async function settle(machines: TeamContext[]) {
  for (const m of machines) await syncStreams(m);

  for (const m of machines) await repairTeam(m.home, m.log.team, m.store);

  for (const m of machines) await syncStreams(m);
}

for (const seed of SEEDS) {
  test(`seed ${seed}: every event reaches every machine exactly once`, async () => {
    const random = prng(seed);
    const dir = freshTestDir(import.meta.file);
    const root = resolve(dir, "store");
    const store = directoryStore(root);
    const people = testIdentities(3);
    const log: TeamLog = await teamOfWriters(store, people);
    const machines: TeamContext[] = [0, 0, 1, 2].map((p, i) => ({
      home: resolve(dir, `machine-${i}`),
      store,
      log,
      me: people[p],
    }));
    const written: string[] = [];

    for (let step = 0; step < STEPS; step++) {
      const machine = machines[Math.floor(random() * machines.length)];
      const roll = random();
      if (roll < 0.5) {
        const text = `event ${step}`;
        appendTeamEvent(
          machine.home,
          { team: log.team, member: machine.me.member },
          "note",
          {},
          { text }
        );
        written.push(text);
      } else if (roll < 0.9) await syncStreams(machine);
      else await deleteRandomSegment(store, root, random);
    }

    await settle(machines);

    for (const machine of machines) {
      const seen = teamEvents(machine.home, log.team).map((e) => String(e.content?.text));
      expect(seen.sort()).toEqual([...written].sort());
    }

    const names = (await store.list("seg/")).filter((n) => !n.endsWith("/manifest"));
    expect(new Set(names).size).toBe(names.length);
  }, 60_000);
}
