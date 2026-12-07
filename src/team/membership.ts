/**
 * The team operations a person runs from this machine: create, join, change
 * membership and list it. Each reads the log against the head this machine
 * pinned, and each change lands in bronze as a team_log event.
 */

import { appendEvent } from "../bronze/events";
import { readAccount, type StoreConfig, storeFor } from "../sync/account";
import type { BlobStore } from "../sync/blob-store";
import { readTeamConfig, saveTeamConfig, type TeamConfig } from "./config";
import { epochKey, readers, startEpoch, wrapEpochKey } from "./epoch";
import { type Identity, memberIdentity } from "./identity";
import { appendEntry, createTeam, readLog, type TeamLog } from "./log";
import {
  applyEntry,
  can,
  cloneState,
  type EntryBody,
  type Epoch,
  type Member,
  type TeamState,
} from "./log-rules";
import { repairTeam } from "./repair";
import { type StreamsResult, syncStreams, type TeamContext } from "./streams";
import { recordLog, streamLengths } from "./team-bronze";

export class TeamError extends Error {}

export async function myIdentity(home: string): Promise<Identity> {
  const account = readAccount(home);
  if (!account)
    throw new TeamError(
      "Team memory keeps your identity in your personal sync, which is not set up here: pal cli sync setup --store <where>"
    );

  return memberIdentity(storeFor(account.store), account.key);
}

function configOrRefuse(home: string): TeamConfig {
  const config = readTeamConfig(home);
  if (!config)
    throw new TeamError("This machine is in no team: pal cli team create or join");

  return config;
}

function pinHead(home: string, config: TeamConfig, log: TeamLog): void {
  saveTeamConfig(home, { ...config, head: log.head });
}

/** Team bronze takes what the store's verified log adds; a log that differs from what bronze holds is refused. */
function recorded(home: string, verified: TeamLog): TeamLog {
  recordLog(home, verified);

  return verified;
}

export async function createTeamHere(
  home: string,
  store: StoreConfig,
  name: string
): Promise<TeamLog> {
  if (readTeamConfig(home)) throw new TeamError("This machine is already in a team");
  const me = await myIdentity(home);
  const team = await createTeam(storeFor(store), name, me);
  const started = await startEpoch(
    storeFor(store),
    await readLog(storeFor(store), team),
    me,
    home
  );
  const log = recorded(home, started);
  pinHead(home, { team, store, head: log.head }, log);
  appendEvent("team_log", { action: "genesis", team, member: me.member, n: 0 });

  return log;
}

/** Joins a team an admin has already added this person to; the team id pins its genesis. */
export async function joinTeamHere(
  home: string,
  store: StoreConfig,
  team: string
): Promise<TeamLog> {
  if (readTeamConfig(home)) throw new TeamError("This machine is already in a team");
  const me = await myIdentity(home);
  const log = recorded(home, await readLog(storeFor(store), team));
  if (!log.state.members.has(me.member))
    throw new TeamError(
      `You are not a member of ${team} yet. Send an admin your public keys: pal cli team identity --json`
    );
  pinHead(home, { team, store, head: log.head }, log);
  appendEvent("team_log", { action: "join", team, member: me.member, n: log.head.n });

  return log;
}

/** The verified log; the head it ends at becomes this machine's new pin. */
export async function currentLog(home: string): Promise<TeamLog> {
  const config = configOrRefuse(home);
  const log = recorded(
    home,
    await readLog(storeFor(config.store), config.team, config.head)
  );
  pinHead(home, config, log);

  return log;
}

/** Who or what an entry is about, for its bronze event. */
function subjectOf(body: EntryBody): { member?: string; role?: string } {
  switch (body.kind) {
    case "add":
      return { member: body.member.member, role: body.role };
    case "role":
      return { member: body.member, role: body.role };
    case "remove":
      return { member: body.member };
    case "define-role":
      return { role: body.role };
    case "genesis":
      return { member: body.owner.member };
    case "epoch":
      return {};
  }
}

/** The member an entry lets read, as they will stand once it is in the log. */
function newReader(log: TeamLog, me: Identity, body: EntryBody): Member | undefined {
  if (body.kind !== "add" && body.kind !== "role") return undefined;
  const member = body.kind === "add" ? body.member.member : body.member;

  return readers({ ...log, state: stateAfter(log, me, body) }).find(
    (m) => m.member === member
  );
}

/** Wraps each epoch the reader lacks to them, so history opens too. */
async function shareKeys(
  ctx: { home: string; store: BlobStore; me: Identity },
  log: TeamLog,
  reader: Member,
  epochs: Epoch[]
) {
  const { home, store, me } = ctx;

  for (const epoch of epochs) {
    const key = await epochKey(store, log, me, epoch, home);
    await wrapEpochKey(store, log, epoch.eid, key, [reader], home);
  }
}

function stateAfter(log: TeamLog, me: Identity, body: EntryBody): TeamState {
  const after = cloneState(log.state);
  applyEntry(after, me.member, body);

  return after;
}

/** The members an entry takes the publish right from. */
function publishLosers(log: TeamLog, me: Identity, body: EntryBody): string[] {
  const after = stateAfter(log, me, body);

  return [...log.state.members.keys()].filter(
    (m) => can(log.state, m, "publish") && !can(after, m, "publish")
  );
}

/**
 * An entry that takes the publish right records how far each loser's streams
 * reached here, after pulling them, so their earlier publishes keep counting
 * and none written later under an old log entry does.
 */
async function withSnapshot(ctx: TeamContext, body: EntryBody): Promise<EntryBody> {
  if (body.kind !== "role" && body.kind !== "remove" && body.kind !== "define-role")
    return body;
  const losers = publishLosers(ctx.log, ctx.me, body);
  if (losers.length === 0) return body;
  await syncStreams(ctx);
  const lines = (m: string) => [m, streamLengths(ctx.home, ctx.log.team, m)];

  return { ...body, snapshot: Object.fromEntries(losers.map(lines)) };
}

/**
 * A new reader's wraps go up before the entry that admits them, so a crash in
 * between leaves only unused wraps and the command can run again.
 */
export async function changeTeam(home: string, asked: EntryBody): Promise<TeamLog> {
  const config = configOrRefuse(home);
  const me = await myIdentity(home);
  const store = storeFor(config.store);
  const before = recorded(home, await readLog(store, config.team, config.head));
  const body = await withSnapshot({ home, store, log: before, me }, asked);
  const reader = newReader(before, me, body);
  if (reader) await shareKeys({ home, store, me }, before, reader, before.state.epochs);
  const log = recorded(home, await appendEntry(store, before, me, body));
  const lateEpochs = log.state.epochs.filter(
    (e) => !before.state.epochs.some((b) => b.eid === e.eid)
  );

  if (reader) await shareKeys({ home, store, me }, log, reader, lateEpochs);
  pinHead(home, config, log);
  appendEvent("team_log", {
    action: body.kind,
    team: config.team,
    ...subjectOf(body),
    n: log.head.n,
  });

  return log;
}

/** Everything a team operation needs: the verified log, this person's identity, the store. */
async function teamContext(home: string): Promise<TeamContext> {
  const config = configOrRefuse(home);
  const [log, me] = await Promise.all([currentLog(home), myIdentity(home)]);

  return { home, store: storeFor(config.store), log, me };
}

export async function syncTeam(home: string): Promise<StreamsResult> {
  const ctx = await teamContext(home);
  const result = await syncStreams(ctx);
  appendEvent("team_sync", {
    team: ctx.log.team,
    pushed: result.pushed,
    pulled: result.pulled,
    rejected: result.rejected.length,
    gaps: result.gaps.length,
  });

  return result;
}

export async function repairHere(home: string): Promise<string[]> {
  const config = configOrRefuse(home);
  const restored = await repairTeam(home, config.team, storeFor(config.store));
  appendEvent("team_sync", { team: config.team, repaired: restored.length });

  return restored;
}

export function memberLines(state: TeamState, me: string): string[] {
  return [...state.members.values()].map(
    (m) => `${m.member}  ${m.role}${m.member === me ? "  (you)" : ""}`
  );
}
