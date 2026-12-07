/**
 * Property simulation of the membership log (plan T4): random members acting in
 * random order, racing admins, and an operator who cuts or swaps entries. After
 * every step the invariants below must hold for a fresh reader.
 */

import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { type BlobStore, directoryStore } from "../src/sync/blob-store";
import type { Identity } from "../src/team/identity";
import {
  appendEntry,
  createTeam,
  type LogHead,
  logName,
  memberRecord,
  readLog,
  type TeamLog,
} from "../src/team/log";
import { type EntryBody, LogRuleError, type Permission } from "../src/team/log-rules";
import { usePalCrypto } from "./lib/pal-crypto";
import { testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

usePalCrypto();

const SEEDS = [1, 2, 3, 4, 5];
const STEPS = 40;
const ROLES = ["owner", "admin", "writer", "reader", "contractor"];
const PERMISSION_SETS: Permission[][] = [
  ["read"],
  ["read", "write"],
  ["read", "write", "publish"],
];

function prng(seed: number) {
  let a = seed;

  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Random = ReturnType<typeof prng>;
const pick = <T>(random: Random, items: T[]): T =>
  items[Math.floor(random() * items.length)];

function randomBody(random: Random, people: Identity[]): EntryBody {
  const target = pick(random, people);
  const kind = pick(random, ["add", "add", "remove", "role", "define-role"] as const);

  if (kind === "add")
    return { kind, member: memberRecord(target), role: pick(random, ROLES) };

  if (kind === "remove") return { kind, member: target.member };

  if (kind === "role") return { kind, member: target.member, role: pick(random, ROLES) };

  return { kind, role: "contractor", permissions: pick(random, PERMISSION_SETS) };
}

/** Invariant: a fresh reader agrees with the writer, and the team keeps an owner. */
async function checkInvariants(store: BlobStore, log: TeamLog): Promise<void> {
  const fresh = await readLog(store, log.team);
  expect(fresh.head).toEqual(log.head);
  expect([...fresh.state.members.values()].some((m) => m.role === "owner")).toBe(true);
  const names = await store.list("log/");
  expect(names).toEqual(names.map((_, n) => logName(n)));
}

/** Invariant: a reader who saw `pinned` refuses a log cut below it or swapped at it. */
async function checkOperatorAttacks(store: BlobStore, log: TeamLog, pinned: LogHead) {
  if (log.head.n === 0) return;
  const lastName = logName(log.head.n);
  const last = (await store.get(lastName)) as Uint8Array;

  const cut = directoryStore(
    `${(store as { root?: string }).root ?? ""}-cut-${log.head.n}`
  );

  for (let n = 0; n < log.head.n; n++)
    await cut.put(logName(n), (await store.get(logName(n))) as Uint8Array);
  await expect(readLog(cut, log.team, pinned)).rejects.toThrow(/rollback|fork/);

  const swapped = new Uint8Array(last);
  swapped[swapped.length - 3] ^= 1;
  await store.put(lastName, swapped);
  await expect(readLog(store, log.team, pinned)).rejects.toThrow();
  await store.put(lastName, last);
}

/** Mostly current members, sometimes anyone, so outsiders and the removed keep trying too. */
function pickActor(random: Random, people: Identity[], log: TeamLog): Identity {
  const members = people.filter((p) => log.state.members.has(p.member));

  return pick(random, random() < 0.8 ? members : people);
}

async function step(store: BlobStore, log: TeamLog, random: Random, people: Identity[]) {
  const racing = random() < 0.2;
  const actor = () => pickActor(random, people, log);
  const actors = racing ? [actor(), actor()] : [actor()];
  const outcomes = await Promise.allSettled(
    actors.map((actor) => appendEntry(store, log, actor, randomBody(random, people)))
  );

  for (const outcome of outcomes)
    if (outcome.status === "rejected" && !(outcome.reason instanceof LogRuleError))
      throw outcome.reason;

  return readLog(store, log.team, log.head);
}

for (const seed of SEEDS) {
  test(`seed ${seed}: ${STEPS} random steps keep every invariant`, async () => {
    const random = prng(seed);
    const dir = resolve(freshTestDir(import.meta.file), "team");
    const store = Object.assign(directoryStore(dir), { root: dir });
    const people = testIdentities(6);
    let log = await readLog(store, await createTeam(store, `sim-${seed}`, people[0]));

    for (let i = 0; i < STEPS; i++) {
      const pinned = log.head;
      log = await step(store, log, random, people);
      await checkInvariants(store, log);

      if (random() < 0.15) await checkOperatorAttacks(store, log, log.head);
      expect(log.head.n).toBeGreaterThanOrEqual(pinned.n);
    }

    expect(log.head.n).toBeGreaterThan(3);
  }, 60_000);
}
