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
import type { EntryBody, TeamState } from "./log-rules";
import { repairTeam } from "./repair";
import { type StreamsResult, syncStreams, type TeamContext } from "./streams";
import { recordLog } from "./team-bronze";
import { teamLog } from "./team-silver";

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

/** Team bronze takes what the store's verified log adds; the log every decision reads comes back from team silver. */
function recorded(home: string, verified: TeamLog): TeamLog {
  recordLog(home, verified);

  return teamLog(home, verified.team, verified.head);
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
    me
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

/** A member who may now read gets every team key the acting member holds, so history opens too. */
async function shareKeysWith(
  store: BlobStore,
  log: TeamLog,
  me: Identity,
  body: EntryBody
) {
  if (body.kind !== "add" && body.kind !== "role") return;
  const member = body.kind === "add" ? body.member.member : body.member;
  const target = readers(log).find((m) => m.member === member);
  if (!target) return;

  for (const epoch of log.state.epochs)
    await wrapEpochKey(store, log, epoch.eid, await epochKey(store, log, me, epoch), [
      target,
    ]);
}

export async function changeTeam(home: string, body: EntryBody): Promise<TeamLog> {
  const config = configOrRefuse(home);
  const me = await myIdentity(home);
  const store = storeFor(config.store);
  const before = recorded(home, await readLog(store, config.team, config.head));
  const log = recorded(home, await appendEntry(store, before, me, body));
  await shareKeysWith(store, log, me, body);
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
