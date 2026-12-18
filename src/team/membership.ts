/**
 * The team operations a person runs from this machine: create, join, change
 * membership and list it. Each reads the log against the head this machine
 * pinned, and each change lands in bronze as a team_log event.
 */

import { appendEvent } from "../bronze/events";
import { logError } from "../core/log";
import { readAccount, type StoreConfig, storeFor } from "../sync/account";
import type { BlobStore } from "../sync/blob-store";
import { canSign } from "../sync/credential-setup";
import {
  clearJoinNotes,
  forgetTeamConfig,
  type KnownTeam,
  leftTeam,
  markLeft,
  readTeamConfig,
  saveFinishJoin,
  saveTeamConfig,
  type TeamConfig,
} from "./config";
import { epochKey, keyOutlivesReader, readers, startEpoch, wrapEpochKey } from "./epoch";
import { type Identity, machineIdentity, memberIdentity } from "./identity";
import { readKnownTeam, saveKnownTeam } from "./known-team";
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
import { retractTeamEvent } from "./retract";
import { type StreamsResult, streamPins, syncStreams, type TeamContext } from "./streams";
import { recordLog, streamLengths, type TeamEvent } from "./team-bronze";

export class TeamError extends Error {}

/** From the personal sync when there is one, so every machine is the same member; else this machine's own. */
export async function myIdentity(home: string): Promise<Identity> {
  const account = readAccount(home);
  if (!account) return machineIdentity(home);

  return memberIdentity(storeFor(account.store), account.key, home);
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

/** After a create or join here: the personal sync carries the team to this person's other machines. */
async function rememberTeam(home: string, store: StoreConfig, log: TeamLog) {
  clearJoinNotes(home);

  try {
    await saveKnownTeam(home, { team: log.team, name: log.state.name, store });
  } catch (err) {
    logError("team:known-team", err);
  }
}

export type SyncedJoin = { joined: TeamLog } | { needsKeys: KnownTeam };

/**
 * Joins the team this person's personal sync names, unless this machine is in
 * one, left that one, or lacks the store's keys, which only a terminal can give.
 */
export async function joinFromPersonalSync(home: string): Promise<SyncedJoin | null> {
  if (readTeamConfig(home)) return null;
  const known = await readKnownTeam(home);
  if (!known || leftTeam(home) === known.team) return null;

  if (!canSign(known.store)) {
    saveFinishJoin(home, known);

    return { needsKeys: known };
  }

  return { joined: await joinTeamHere(home, known.store, known.team) };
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
  pinHead(home, { team, store, head: log.head, member: me.member }, log);
  await rememberTeam(home, store, log);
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
  pinHead(home, { team, store, head: log.head, member: me.member }, log);
  await rememberTeam(home, store, log);
  appendEvent("team_log", { action: "join", team, member: me.member, n: log.head.n });

  return log;
}

/**
 * Forgets the team on this machine only: membership, the log, team bronze and
 * the store are untouched, so `join --team --store` brings it back in its role.
 */
export async function leaveTeamHere(home: string): Promise<TeamConfig> {
  const config = configOrRefuse(home);
  const me = await myIdentity(home);
  forgetTeamConfig(home);
  markLeft(home, config.team);
  appendEvent("team_log", { action: "left", team: config.team, member: me.member });

  return config;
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

/** The members an entry takes a permission from. */
function losers(
  log: TeamLog,
  me: Identity,
  body: EntryBody,
  permission: "publish" | "read" | "write"
): string[] {
  const after = stateAfter(log, me, body);

  return [...log.state.members.keys()].filter(
    (m) => can(log.state, m, permission) && !can(after, m, permission)
  );
}

/** Taking read from someone replaces the team key, so the author must be able to rotate it. */
function requireRotateFor(log: TeamLog, me: Identity, body: EntryBody): void {
  if (losers(log, me, body, "read").length && !can(log.state, me.member, "rotate"))
    throw new TeamError(
      "This change takes read from someone, which replaces the team key; your role cannot rotate it"
    );
}

/**
 * Replaces the team key when someone lost read since it began, wrapped only to
 * those who still read. Run after such a change and at each sync, so a crash in
 * between is caught up by the next machine that may rotate.
 */
async function rotateIfNeeded(
  home: string,
  ctx: { store: BlobStore; me: Identity },
  log: TeamLog
): Promise<TeamLog> {
  if (!keyOutlivesReader(log) || !can(log.state, ctx.me.member, "rotate")) return log;
  const rotated = recorded(home, await startEpoch(ctx.store, log, ctx.me, home));
  appendEvent("team_log", {
    action: "epoch",
    team: log.team,
    member: ctx.me.member,
    n: rotated.head.n,
  });

  return rotated;
}

/**
 * An entry that takes the publish or write right records how far each loser's
 * streams reached here, after pulling them, so their earlier work keeps
 * counting for everyone and nothing they write later does.
 */
async function withSnapshot(ctx: TeamContext, body: EntryBody): Promise<EntryBody> {
  if (body.kind !== "role" && body.kind !== "remove" && body.kind !== "define-role")
    return body;
  const publishers = losers(ctx.log, ctx.me, body, "publish");
  const writers = losers(ctx.log, ctx.me, body, "write");
  if (publishers.length === 0 && writers.length === 0) return body;
  await syncStreams(ctx);
  const lines = (m: string) => [m, streamLengths(ctx.home, ctx.log.team, m)];
  const pins = (m: string) => [m, streamPins(ctx.home, ctx.log.team, m)];

  return {
    ...body,
    ...(publishers.length && { snapshot: Object.fromEntries(publishers.map(lines)) }),
    ...(writers.length && { streams: Object.fromEntries(writers.map(pins)) }),
  };
}

/**
 * A new reader's wraps go up before the entry that admits them, so a crash in
 * between leaves only unused wraps and the command can run again. A change that
 * takes read is followed by a new team key.
 */
export async function changeTeam(home: string, asked: EntryBody): Promise<TeamLog> {
  const config = configOrRefuse(home);
  const me = await myIdentity(home);
  const store = storeFor(config.store);
  const before = recorded(home, await readLog(store, config.team, config.head));
  requireRotateFor(before, me, asked);
  const body = await withSnapshot({ home, store, log: before, me }, asked);
  const reader = newReader(before, me, body);
  if (reader) await shareKeys({ home, store, me }, before, reader, before.state.epochs);
  const log = recorded(home, await appendEntry(store, before, me, body));
  const lateEpochs = log.state.epochs.filter(
    (e) => !before.state.epochs.some((b) => b.eid === e.eid)
  );

  if (reader) await shareKeys({ home, store, me }, log, reader, lateEpochs);
  appendEvent("team_log", {
    action: body.kind,
    team: config.team,
    ...subjectOf(body),
    n: log.head.n,
  });
  const final = await rotateIfNeeded(home, { store, me }, log);
  pinHead(home, config, final);

  return final;
}

/** Everything a team operation needs: the verified log, this person's identity, the store. */
async function teamContext(home: string): Promise<TeamContext> {
  const config = configOrRefuse(home);
  const [log, me] = await Promise.all([currentLog(home), myIdentity(home)]);

  return { home, store: storeFor(config.store), log, me };
}

export async function syncTeam(home: string): Promise<StreamsResult> {
  const found = await teamContext(home);
  const log = await rotateIfNeeded(home, found, found.log);
  const config = configOrRefuse(home);
  if (log !== found.log || config.member !== found.me.member)
    pinHead(home, { ...config, member: found.me.member }, log);
  const ctx = { ...found, log };
  const result = await syncStreams(ctx);
  appendEvent(
    "team_sync",
    {
      team: ctx.log.team,
      pushed: result.pushed,
      pulled: result.pulled,
      rejected: result.rejected.length,
      gaps: result.gaps.length,
    },
    { content: { refused: result.rejected, missing: result.gaps } }
  );

  return result;
}

export async function repairHere(home: string): Promise<string[]> {
  const config = configOrRefuse(home);
  const restored = await repairTeam(home, config.team, storeFor(config.store));
  appendEvent("team_sync", { team: config.team, repaired: restored.length });

  return restored;
}

/** Retracts one of this person's own shared events; the retraction lands in team bronze and the audit. */
export async function retractHere(home: string, id: string): Promise<TeamEvent> {
  const config = configOrRefuse(home);
  const me = await myIdentity(home);
  const retraction = retractTeamEvent(home, { team: config.team, member: me.member }, id);
  appendEvent("team_retract", {
    team: config.team,
    event: id,
    eventType: retraction.fields.type as string,
  });

  return retraction;
}

export function memberLines(
  state: TeamState,
  me: string,
  names: ReadonlyMap<string, string> = new Map()
): string[] {
  return [...state.members.values()].map((m) =>
    [m.member, m.role, names.get(m.member), m.member === me ? "(you)" : undefined]
      .filter(Boolean)
      .join("  ")
  );
}
