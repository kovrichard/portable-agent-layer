/**
 * The team's membership log in its store: `log/<n>`, one signed entry each,
 * written with a put that refuses to replace. Every entry names the hash of the
 * one before it; the team id is the hash of the genesis entry, so a member who
 * knows the id cannot be shown another team's log.
 */

import { fetchAhead } from "../sync/ahead";
import type { BlobStore } from "../sync/blob-store";
import type { Identity } from "./identity";
import {
  applyEntry,
  cloneState,
  type EntryBody,
  genesisState,
  LogRuleError,
  type Member,
  type TeamState,
} from "./log-rules";
import { sign, verifyAll } from "./pq";

const CONTEXT = "pal-team-log/v1";
const NAME_DIGITS = 8;

interface Entry {
  v: 1;
  n: number;
  prev: string | null;
  ts: string;
  author: string;
  body: EntryBody;
}

interface StoredEntry {
  entry: string;
  sig: string;
}

export interface LogHead {
  n: number;
  hash: string;
}

export interface TeamLog {
  team: string;
  state: TeamState;
  head: LogHead;
  entries: Entry[];
  /** Each entry exactly as stored and signed, so team bronze can keep it. */
  raw: string[];
}

export type LogFailure =
  "tampered" | "bad-signature" | "rollback" | "fork" | "wrong-team";

export class LogError extends Error {
  constructor(
    readonly failure: LogFailure,
    detail: string
  ) {
    super(`team log ${failure}: ${detail}`);
  }
}

export const logName = (n: number) => `log/${String(n).padStart(NAME_DIGITS, "0")}`;

const sha384 = (bytes: Uint8Array) =>
  new Bun.CryptoHasher("sha384").update(bytes).digest("hex");

/** The hash a later entry or a manifest names for entry n of a verified log, or undefined past its head. */
export function entryHash(log: TeamLog, n: number): string | undefined {
  const raw = log.raw[n];

  return raw === undefined ? undefined : sha384(new TextEncoder().encode(raw));
}

/** The team id: the first 32 hex digits of SHA-384 over the stored genesis entry. */
const teamIdOf = (genesisBytes: Uint8Array) => sha384(genesisBytes).slice(0, 32);

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

export function memberRecord(identity: Identity): Member {
  return {
    member: identity.member,
    kemPublicKey: b64(identity.kem.publicKey),
    signingPublicKey: b64(identity.signing.publicKey),
  };
}

function encodeEntry(entry: Entry, author: Identity): Uint8Array {
  const text = JSON.stringify(entry);
  const sig = sign(author.signing.secretKey, CONTEXT, new TextEncoder().encode(text));

  return new TextEncoder().encode(JSON.stringify({ entry: text, sig: b64(sig) }));
}

interface Fetched {
  bytes: Uint8Array;
  stored: StoredEntry;
  entry: Entry;
}

function parseStored(bytes: Uint8Array, n: number): Fetched {
  try {
    const stored = JSON.parse(new TextDecoder().decode(bytes)) as StoredEntry;

    return { bytes, stored, entry: JSON.parse(stored.entry) as Entry };
  } catch {
    throw new LogError("tampered", `entry ${n} is not a log entry`);
  }
}

async function fetchAll(store: BlobStore): Promise<Fetched[]> {
  const names = (await store.list("log/")).sort();
  const fetched: Fetched[] = [];

  await fetchAhead(
    names,
    (name) => store.get(name),
    async (name, fetching) => {
      const n = fetched.length;
      if (name !== logName(n)) throw new LogError("tampered", `entry ${n} is missing`);
      const bytes = await fetching;
      if (!bytes) throw new LogError("tampered", `entry ${n} vanished`);
      fetched.push(parseStored(bytes, n));
    }
  );

  return fetched;
}

function checkLinks(fetched: Fetched[]): void {
  let prev: string | null = null;

  for (const [n, { entry, bytes }] of fetched.entries()) {
    if (entry.v !== 1 || entry.n !== n || entry.prev !== prev)
      throw new LogError("tampered", `entry ${n} does not follow entry ${n - 1}`);
    prev = sha384(bytes);
  }
}

function replay(fetched: Fetched[]): { state: TeamState; signers: string[] } {
  const genesis = fetched[0].entry.body;
  if (genesis.kind !== "genesis")
    throw new LogError("tampered", "entry 0 is not genesis");
  let state = asTampered(0, () => genesisState(genesis));
  const signers = [genesis.owner.signingPublicKey];

  for (const { entry } of fetched.slice(1)) {
    signers.push(state.members.get(entry.author)?.signingPublicKey ?? "");
    state = applied(state, entry);
  }

  return { state, signers };
}

/** A stored entry its rules refuse means the store was tampered with. */
function asTampered<T>(n: number, work: () => T): T {
  try {
    return work();
  } catch (err) {
    if (err instanceof LogRuleError)
      throw new LogError("tampered", `entry ${n}: ${err.message}`);
    throw err;
  }
}

/** The state after one stored entry. */
function applied(state: TeamState, entry: Entry): TeamState {
  const next = cloneState(state);
  asTampered(entry.n, () => applyEntry(next, entry.author, entry.body));

  return next;
}

/** Checks the signatures from entry `from` on; the ones before it are bound by the hash chain to a head already verified. */
function checkSignatures(fetched: Fetched[], signers: string[], from: number): void {
  const verdicts = verifyAll(
    fetched.slice(from).map(({ stored }, i) => ({
      publicKey: new Uint8Array(Buffer.from(signers[from + i], "base64")),
      context: CONTEXT,
      message: new TextEncoder().encode(stored.entry),
      signature: new Uint8Array(Buffer.from(stored.sig, "base64")),
    }))
  );
  const bad = verdicts.indexOf(false);
  if (bad >= 0) throw new LogError("bad-signature", `entry ${from + bad}`);
}

function checkPin(fetched: Fetched[], pinned: LogHead | undefined): void {
  if (!pinned) return;

  if (fetched.length <= pinned.n)
    throw new LogError("rollback", `the log ends before entry ${pinned.n}`);

  if (sha384(fetched[pinned.n].bytes) !== pinned.hash)
    throw new LogError("fork", `entry ${pinned.n} is not the one seen before`);
}

/**
 * Reads and verifies the whole log: links, the genesis behind the team id,
 * every rule at its position, the head seen last time, and every signature
 * after that head. A pin must be a head this machine verified itself.
 */
export async function readLog(
  store: BlobStore,
  team: string,
  pinned?: LogHead
): Promise<TeamLog> {
  const fetched = await fetchAll(store);
  const { state, signers } = checked(team, fetched, pinned);
  checkSignatures(fetched, signers, pinned ? pinned.n + 1 : 0);

  return teamLogOf(team, fetched, state);
}

function checked(team: string, fetched: Fetched[], pinned?: LogHead) {
  if (fetched.length === 0) throw new LogError("wrong-team", "the store holds no team");

  if (teamIdOf(fetched[0].bytes) !== team)
    throw new LogError(
      "wrong-team",
      `this store's team is ${teamIdOf(fetched[0].bytes)}`
    );

  checkLinks(fetched);
  checkPin(fetched, pinned);

  return replay(fetched);
}

function teamLogOf(team: string, fetched: Fetched[], state: TeamState): TeamLog {
  const last = fetched.length - 1;

  return {
    team,
    state,
    head: { n: last, hash: sha384(fetched[last].bytes) },
    entries: fetched.map((f) => f.entry),
    raw: fetched.map((f) => new TextDecoder().decode(f.bytes)),
  };
}

/** The team as it stood right after each entry of an already verified log, in one replay. */
export function statesOf(log: TeamLog): TeamState[] {
  const [genesis, ...rest] = log.entries;
  if (genesis.body.kind !== "genesis")
    throw new LogError("tampered", "entry 0 is not genesis");
  const states = [genesisState(genesis.body)];

  for (const entry of rest) states.push(applied(states.at(-1) as TeamState, entry));

  return states;
}

/** Starts a team in an empty store, its creator the first owner. Returns the team id. */
export async function createTeam(
  store: BlobStore,
  name: string,
  owner: Identity
): Promise<string> {
  if ((await store.list("log/")).length > 0)
    throw new LogError("wrong-team", "this store already holds a team");
  const entry: Entry = {
    v: 1,
    n: 0,
    prev: null,
    ts: new Date().toISOString(),
    author: owner.member,
    body: { kind: "genesis", name, owner: memberRecord(owner) },
  };
  const bytes = encodeEntry(entry, owner);
  if (!(await store.put(logName(0), bytes, { ifAbsent: true })))
    throw new LogError("wrong-team", "another team was created in this store first");

  return teamIdOf(bytes);
}

/**
 * Appends one entry after checking it against the current state. When another
 * admin wins the race for the same position, the log is read again and the
 * entry checked and placed after theirs.
 */
export async function appendEntry(
  store: BlobStore,
  log: TeamLog,
  author: Identity,
  body: EntryBody,
  attempts = 3
): Promise<TeamLog> {
  applyEntry(cloneState(log.state), author.member, body);
  const entry: Entry = {
    v: 1,
    n: log.head.n + 1,
    prev: log.head.hash,
    ts: new Date().toISOString(),
    author: author.member,
    body,
  };
  if (await store.put(logName(entry.n), encodeEntry(entry, author), { ifAbsent: true }))
    return readLog(store, log.team, log.head);

  if (attempts <= 1)
    throw new LogError("fork", "lost the race for the next entry too often");
  const fresh = await readLog(store, log.team, log.head);

  return appendEntry(store, fresh, author, body, attempts - 1);
}
