/**
 * Joining by invite. An admin's invite is one code: the team, its store, the
 * role and a single-use secret that expires. The newcomer's join request goes to
 * the store with their public keys, signed by that secret, and both sides derive
 * the same PIN from the secret and those keys. The admin approves by the PIN the
 * newcomer reads out, so keys swapped in the store show up as a different PIN.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { appendEvent } from "../bronze/events";
import { stateDir } from "../core/paths";
import { type StoreConfig, storeFor } from "../sync/account";
import { readTeamConfig } from "./config";
import { memberRecord, readLog } from "./log";
import { can, type Member } from "./log-rules";
import {
  changeTeam,
  currentLog,
  joinTeamHere,
  myIdentity,
  TeamError,
} from "./membership";
import { appendTeamEvent } from "./team-bronze";

const PREFIX = "pal1-";
const DAY_MS = 86_400_000;
const PIN_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

interface Invite {
  v: 1;
  team: string;
  store: StoreConfig;
  id: string;
  secret: string;
  role: string;
  expires: string;
}

interface KeptInvite {
  id: string;
  secret: string;
  role: string;
  expires: string;
  used?: boolean;
}

interface JoinRequest {
  invite: string;
  member: Member;
  mac: string;
}

export interface PendingRequest {
  pin: string;
  member: string;
  role: string;
  invite: string;
}

const requestName = (invite: string) => `join/${invite}`;
const invitesFile = (home: string, team: string) =>
  resolve(stateDir(home), "team", team, "invites.json");
const pendingFile = (home: string) => resolve(stateDir(home), "team", "pending.json");

const hmac = (secret: string, label: string, member: Member) =>
  createHmac("sha256", Buffer.from(secret, "base64url"))
    .update(`${label}|${member.member}|${member.kemPublicKey}|${member.signingPublicKey}`)
    .digest();

/** Eight Crockford base32 characters from 40 bits, as XXXX-XXXX. */
export function pinOf(secret: string, member: Member): string {
  const bits = hmac(secret, "pal-team-pin/v1", member).readUIntBE(0, 5);
  const chars = Array.from(
    { length: 8 },
    (_, i) => PIN_ALPHABET[Math.floor(bits / 32 ** (7 - i)) % 32]
  );

  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

const macOf = (secret: string, invite: string, member: Member) =>
  hmac(secret, `pal-team-join/v1|${invite}`, member).toString("hex");

const normalizePin = (pin: string) => pin.toUpperCase().replace(/[^0-9A-Z]/g, "");

export function encodeInvite(invite: Invite): string {
  return PREFIX + Buffer.from(JSON.stringify(invite)).toString("base64url");
}

export function decodeInvite(code: string): Invite {
  const refuse = () =>
    new TeamError(
      "This is not a team invite: ask the admin for a fresh pal cli team invite"
    );

  if (!code.startsWith(PREFIX)) throw refuse();

  try {
    const invite = JSON.parse(
      Buffer.from(code.slice(PREFIX.length), "base64url").toString()
    );
    if (invite.v !== 1 || !invite.team || !invite.store || !invite.secret) throw refuse();

    return invite as Invite;
  } catch {
    throw refuse();
  }
}

function readJson<T>(file: string, absent: T): T {
  if (!existsSync(file)) return absent;

  try {
    return JSON.parse(readFileSync(file, "utf-8")) as T;
  } catch {
    throw new TeamError(`${file} is damaged; remove it and start again`);
  }
}

const readKept = (home: string, team: string) =>
  readJson<KeptInvite[]>(invitesFile(home, team), []);

function saveKept(home: string, team: string, invites: KeptInvite[]): void {
  mkdirSync(dirname(invitesFile(home, team)), { recursive: true });
  writeFileSync(invitesFile(home, team), JSON.stringify(invites, null, 2), {
    mode: 0o600,
  });
}

/** A single-use invite for `role`, valid for a day; only someone who may manage members can make one. */
export async function createInvite(
  home: string,
  role: string,
  now = new Date()
): Promise<string> {
  const config = readTeamConfig(home);
  if (!config)
    throw new TeamError("This machine is in no team: pal cli team create or join");
  const [log, me] = await Promise.all([currentLog(home), myIdentity(home)]);
  if (!can(log.state, me.member, "manage-members"))
    throw new TeamError("Your role cannot invite: it needs manage-members");

  if (!log.state.roles.has(role)) throw new TeamError(`unknown role ${role}`);

  const invite: Invite = {
    v: 1,
    team: log.team,
    store: config.store,
    id: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex"),
    secret: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"),
    role,
    expires: new Date(now.getTime() + DAY_MS).toISOString(),
  };
  saveKept(home, log.team, [
    ...readKept(home, log.team),
    { id: invite.id, secret: invite.secret, role, expires: invite.expires },
  ]);
  appendEvent("team_invite", {
    action: "created",
    team: log.team,
    invite: invite.id,
    role,
  });
  appendTeamEvent(home, { team: log.team, member: me.member }, "invite_created", {
    invite: invite.id,
    role,
    expires: invite.expires,
  });

  return encodeInvite(invite);
}

function savePending(
  home: string,
  pending: { team: string; store: StoreConfig; pin: string }
) {
  mkdirSync(dirname(pendingFile(home)), { recursive: true });
  writeFileSync(pendingFile(home), JSON.stringify(pending, null, 2));
}

const readPending = (home: string) =>
  readJson<{ team: string; store: StoreConfig; pin: string } | null>(
    pendingFile(home),
    null
  );

export type JoinOutcome =
  | { joined: string; members: number }
  | { pin: string; team: string };

/** Asks to join with an invite: uploads a signed request and returns the PIN, or joins when already approved. */
export async function requestJoin(
  home: string,
  code: string,
  now = new Date(),
  prepare: (store: StoreConfig) => Promise<StoreConfig> = async (s) => s
): Promise<JoinOutcome> {
  if (readTeamConfig(home)) throw new TeamError("This machine is already in a team");
  const decoded = decodeInvite(code);
  if (new Date(decoded.expires) < now)
    throw new TeamError("This invite has expired: ask the admin for a fresh one");

  const invite = { ...decoded, store: await prepare(decoded.store) };

  const store = storeFor(invite.store);
  const [log, me] = await Promise.all([readLog(store, invite.team), myIdentity(home)]);
  if (log.state.members.has(me.member))
    return finishJoin(home, invite.store, invite.team);

  const member = memberRecord(me);
  const request: JoinRequest = {
    invite: invite.id,
    member,
    mac: macOf(invite.secret, invite.id, member),
  };
  const sent = await store.put(
    requestName(invite.id),
    new TextEncoder().encode(JSON.stringify(request)),
    { ifAbsent: true }
  );
  if (
    !sent &&
    parseRequest(await store.get(requestName(invite.id)))?.member.member !== me.member
  )
    throw new TeamError("This invite was already used: ask the admin for a fresh one");

  const pin = pinOf(invite.secret, member);
  savePending(home, { team: invite.team, store: invite.store, pin });
  appendEvent("team_invite", {
    action: "requested",
    team: invite.team,
    invite: invite.id,
    member: me.member,
  });

  return { pin, team: log.state.name };
}

async function finishJoin(
  home: string,
  store: StoreConfig,
  team: string
): Promise<JoinOutcome> {
  const log = await joinTeamHere(home, store, team);
  rmSync(pendingFile(home), { force: true });

  return { joined: log.state.name, members: log.state.members.size };
}

/** Completes a requested join once an admin approved it; says it still waits otherwise. */
export async function joinIfApproved(home: string): Promise<JoinOutcome | null> {
  const pending = readPending(home);
  if (!pending || readTeamConfig(home)) return null;

  const [log, me] = await Promise.all([
    readLog(storeFor(pending.store), pending.team),
    myIdentity(home),
  ]);
  if (!log.state.members.has(me.member))
    throw new TeamError(
      `Your join request waits for an admin: read them your PIN ${pending.pin}, then run pal cli team sync again`
    );

  return finishJoin(home, pending.store, pending.team);
}

function parseRequest(bytes: Uint8Array | null): JoinRequest | null {
  if (!bytes) return null;

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as JoinRequest;
  } catch {
    return null;
  }
}

const sameMac = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Join requests that carry a live invite of this machine's and its signature, each with its PIN. */
export async function pendingRequests(
  home: string,
  now = new Date()
): Promise<PendingRequest[]> {
  const config = readTeamConfig(home);
  if (!config)
    throw new TeamError("This machine is in no team: pal cli team create or join");
  const log = await currentLog(home);
  const store = storeFor(config.store);
  const kept = new Map(readKept(home, log.team).map((i) => [i.id, i]));
  const found: PendingRequest[] = [];

  for (const name of await store.list("join/")) {
    const request = parseRequest(await store.get(name));
    const invite = request && kept.get(request.invite);
    const live = invite && !invite.used && new Date(invite.expires) >= now;
    if (!request || !live || name !== requestName(invite.id)) continue;

    if (!sameMac(request.mac ?? "", macOf(invite.secret, invite.id, request.member)))
      continue;

    if (log.state.members.has(request.member.member)) continue;

    found.push({
      pin: pinOf(invite.secret, request.member),
      member: request.member.member,
      role: invite.role,
      invite: invite.id,
    });
  }

  return found;
}

/** Adds the requester whose PIN the admin was read out, with the invite's role, and spends the invite. */
export async function approveByPin(home: string, pin: string): Promise<PendingRequest> {
  const wanted = normalizePin(pin);
  const match = (await pendingRequests(home)).find((r) => normalizePin(r.pin) === wanted);
  if (!match)
    throw new TeamError(
      `No join request has PIN ${pin}: check it with the person, or see pal cli team requests`
    );

  const config = readTeamConfig(home) as NonNullable<ReturnType<typeof readTeamConfig>>;
  const request = parseRequest(
    await storeFor(config.store).get(requestName(match.invite))
  ) as JoinRequest;
  const log = await changeTeam(home, {
    kind: "add",
    member: request.member,
    role: match.role,
  });
  appendTeamEvent(
    home,
    { team: config.team, member: (await myIdentity(home)).member },
    "join_approved",
    {
      invite: match.invite,
      member: match.member,
      role: match.role,
      pin: match.pin,
      logN: log.head.n,
    }
  );
  saveKept(
    home,
    config.team,
    readKept(home, config.team).map((i) =>
      i.id === match.invite ? { ...i, used: true } : i
    )
  );
  appendEvent("team_invite", {
    action: "approved",
    team: config.team,
    invite: match.invite,
    member: match.member,
    role: match.role,
  });

  return match;
}
