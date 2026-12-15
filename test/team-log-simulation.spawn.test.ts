/**
 * Property simulation of the membership log (plan T4): random members acting in
 * random order, racing admins, machines that die just before or after a put, and
 * an operator who cuts, swaps, reorders or forks entries. After every step the
 * invariants below must hold for a fresh reader.
 */

import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { type BlobStore, directoryStore } from "../src/sync/blob-store";
import type { Identity } from "../src/team/identity";
import {
  appendEntry,
  createTeam,
  entryHash,
  type LogHead,
  logName,
  memberRecord,
  readLog,
  type TeamLog,
} from "../src/team/log";
import { type EntryBody, LogRuleError, type Permission } from "../src/team/log-rules";
import { testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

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

/** A second view of the store the operator can show someone: entry n of the view is entry order[n] of the store. */
async function viewOf(
  store: BlobStore,
  name: string,
  order: number[]
): Promise<BlobStore> {
  const view = directoryStore(`${(store as { root?: string }).root ?? ""}-${name}`);

  for (const [n, from] of order.entries())
    await view.put(logName(n), (await store.get(logName(from))) as Uint8Array);

  return view;
}

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Invariant: a reader who saw `pinned` refuses a log cut below it, swapped at it, or with two entries reordered. */
async function checkOperatorAttacks(store: BlobStore, log: TeamLog, pinned: LogHead) {
  if (log.head.n === 0) return;
  const lastName = logName(log.head.n);
  const last = (await store.get(lastName)) as Uint8Array;

  const cut = await viewOf(store, `cut-${log.head.n}`, upTo(log.head.n));
  await expect(readLog(cut, log.team, pinned)).rejects.toThrow(/rollback|fork/);

  const swapped = new Uint8Array(last);
  swapped[swapped.length - 3] ^= 1;
  await store.put(lastName, swapped);
  await expect(readLog(store, log.team, pinned)).rejects.toThrow();
  await store.put(lastName, last);

  if (log.head.n < 2) return;
  const order = upTo(log.head.n + 1);
  [order[log.head.n - 1], order[log.head.n]] = [log.head.n, log.head.n - 1];
  const reordered = await viewOf(store, `reordered-${log.head.n}`, order);
  await expect(readLog(reordered, log.team)).rejects.toThrow(/does not follow/);
}

/**
 * Invariant: when the operator ignores refuse-to-replace and shows two owners
 * different entries at the same position, neither accepts the other's view,
 * and a manifest signed on one names an entry hash the other does not hold.
 */
async function checkSplitView(store: BlobStore, log: TeamLog, people: Identity[]) {
  const owners = people.filter((p) => log.state.members.get(p.member)?.role === "owner");
  const [a, b] = [owners[0], owners.at(-1) as Identity];
  const entries = upTo(log.head.n + 1);
  const [viewA, viewB] = await Promise.all([
    viewOf(store, `view-a-${log.head.n}`, entries),
    viewOf(store, `view-b-${log.head.n}`, entries),
  ]);
  const forkBody = (permissions: Permission[]): EntryBody => ({
    kind: "define-role",
    role: "forked",
    permissions,
  });
  const seenByA = await appendEntry(viewA, log, a, forkBody(["read"]));
  const seenByB = await appendEntry(viewB, log, b, forkBody(["read", "write"]));

  await expect(readLog(viewB, log.team, seenByA.head)).rejects.toThrow(/fork/);
  await expect(readLog(viewA, log.team, seenByB.head)).rejects.toThrow(/fork/);
  expect(entryHash(seenByA, seenByB.head.n)).not.toBe(seenByB.head.hash);
}

/** Mostly current members, sometimes anyone, so outsiders and the removed keep trying too. */
function pickActor(random: Random, people: Identity[], log: TeamLog): Identity {
  const members = people.filter((p) => log.state.members.has(p.member));

  return pick(random, random() < 0.8 ? members : people);
}

class Crash extends Error {}

/** The store as seen by a machine that may die just before or just after any put reaches it. */
function crashing(
  store: BlobStore,
  random: Random,
  written: { count: number }
): BlobStore {
  return {
    get: (name) => store.get(name),
    list: (prefix) => store.list(prefix),
    async put(name, data, options) {
      const roll = random();
      if (roll < 0.1) throw new Crash(`died before ${name}`);
      const stored = await store.put(name, data, options);
      written.count += Number(stored);

      if (roll < 0.2) throw new Crash(`died after ${name}`);

      return stored;
    },
  };
}

const expected = (reason: unknown) =>
  reason instanceof LogRuleError || reason instanceof Crash;

/** Invariant: every entry that reached the store is in the log, once, and nothing else is. */
async function step(store: BlobStore, log: TeamLog, random: Random, people: Identity[]) {
  const racing = random() < 0.2;
  const actor = () => pickActor(random, people, log);
  const actors = racing ? [actor(), actor()] : [actor()];
  const written = { count: 0 };
  const machine = crashing(store, random, written);
  const outcomes = await Promise.allSettled(
    actors.map((actor) => appendEntry(machine, log, actor, randomBody(random, people)))
  );

  for (const outcome of outcomes)
    if (outcome.status === "rejected" && !expected(outcome.reason)) throw outcome.reason;

  const after = await readLog(store, log.team, log.head);
  expect(after.head.n).toBe(log.head.n + written.count);

  return after;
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

      if (random() < 0.1) await checkSplitView(store, log, people);
      expect(log.head.n).toBeGreaterThanOrEqual(pinned.n);
    }

    expect(log.head.n).toBeGreaterThan(3);
  }, 60_000);
}
