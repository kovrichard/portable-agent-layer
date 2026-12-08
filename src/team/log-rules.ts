/**
 * What a membership log entry may do, judged at its position in the log: the
 * author's role then, not now, decides. Pure: no keys, no store.
 */

export const PERMISSIONS = [
  "read",
  "write",
  "publish",
  "manage-members",
  "manage-roles",
  "rotate",
  "redact",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export interface Member {
  member: string;
  kemPublicKey: string;
  signingPublicKey: string;
}

const SIGNING_KEY_BYTES = 1985;
const SIGNING_KEY_VERSION = 1;
const KEM_KEY_BYTES = 1216;
const EPOCH_ID = /^[0-9a-f]{32}$/;

/** A member's id: the first 16 bytes of SHA-256 over its signing public key, in hex. */
export function memberId(signingPublicKey: Uint8Array): string {
  return new Bun.CryptoHasher("sha256")
    .update(signingPublicKey)
    .digest("hex")
    .slice(0, 32);
}

const keyBytes = (text: string) => new Uint8Array(Buffer.from(String(text), "base64"));

/** Why a member record cannot be admitted, or null: keys of the right shape, an id derived from the signing key. */
function memberRecordProblem(m: Member): string | null {
  const signing = keyBytes(m.signingPublicKey);
  if (signing.length !== SIGNING_KEY_BYTES || signing[0] !== SIGNING_KEY_VERSION)
    return `${m.member}'s signing key is not ${SIGNING_KEY_BYTES} bytes, version ${SIGNING_KEY_VERSION}`;

  if (keyBytes(m.kemPublicKey).length !== KEM_KEY_BYTES)
    return `${m.member}'s key exchange key is not ${KEM_KEY_BYTES} bytes`;

  return memberId(signing) === m.member
    ? null
    : `${m.member} is not the id of the signing key it names`;
}

function requireMemberRecord(m: Member): void {
  const problem = memberRecordProblem(m);
  if (problem) refuse(problem);
}

/**
 * For each member an entry takes the publish right from: how many lines of each
 * of their streams the author held. Their publishes past those lines do not count.
 */
type PublishSnapshot = Record<string, Record<string, number>>;

/** The last segment of a stream the author held, and a hash over its segment list up to there. */
export interface StreamPin {
  seq: number;
  hash: string;
}

/**
 * For each member an entry takes write from: where each of their streams stood
 * for the author. Their earlier work stays readable for everyone, nothing later.
 */
type StreamSnapshot = Record<string, Record<string, StreamPin>>;

interface TakesRights {
  snapshot?: PublishSnapshot;
  streams?: StreamSnapshot;
}

export type EntryBody =
  | { kind: "genesis"; name: string; owner: Member }
  | { kind: "add"; member: Member; role: string }
  | ({ kind: "remove"; member: string } & TakesRights)
  | ({ kind: "role"; member: string; role: string } & TakesRights)
  | ({ kind: "define-role"; role: string; permissions: Permission[] } & TakesRights)
  | { kind: "epoch"; eid: string; commit: string };

/** The team key in force: its id, and a hash that commits to the key without revealing it. */
export interface Epoch {
  eid: string;
  commit: string;
}

export interface TeamState {
  name: string;
  members: Map<string, Member & { role: string }>;
  roles: Map<string, Permission[]>;
  epochs: Epoch[];
}

export class LogRuleError extends Error {}

const DEFAULT_ROLES: Record<string, Permission[]> = {
  owner: [...PERMISSIONS],
  admin: ["read", "write", "publish", "manage-members", "rotate", "redact"],
  writer: ["read", "write"],
  reader: ["read"],
};

export function genesisState(body: Extract<EntryBody, { kind: "genesis" }>): TeamState {
  requireMemberRecord(body.owner);

  return {
    name: body.name,
    members: new Map([[body.owner.member, { ...body.owner, role: "owner" }]]),
    roles: new Map(Object.entries(DEFAULT_ROLES)),
    epochs: [],
  };
}

function permissionsOf(state: TeamState, member: string): Permission[] {
  const role = state.members.get(member)?.role;

  return role ? (state.roles.get(role) ?? []) : [];
}

export const can = (state: TeamState, member: string, permission: Permission) =>
  permissionsOf(state, member).includes(permission);

/** A role that can change who is in the team or what roles mean; only owners hand it out or take it away. */
function isPrivileged(state: TeamState, role: string): boolean {
  const permissions = state.roles.get(role) ?? [];

  return permissions.includes("manage-members") || permissions.includes("manage-roles");
}

function refuse(reason: string): never {
  throw new LogRuleError(reason);
}

function requireRole(state: TeamState, role: string): void {
  if (!state.roles.has(role)) refuse(`unknown role ${role}`);
}

function requireMember(state: TeamState, member: string) {
  return state.members.get(member) ?? refuse(`${member} is not a member`);
}

/** Managing members needs manage-members; touching a privileged role or member needs manage-roles too. */
function requireManager(state: TeamState, author: string, roles: string[]): void {
  if (!can(state, author, "manage-members")) refuse(`${author} may not manage members`);

  const privileged = roles.some((role) => isPrivileged(state, role));
  if (privileged && !can(state, author, "manage-roles"))
    refuse(`only an owner may give or take a privileged role`);
}

function ownersAfter(state: TeamState, member: string, role: string | null): number {
  return [...state.members.values()].filter((m) =>
    m.member === member ? role === "owner" : m.role === "owner"
  ).length;
}

function requireOwnerLeft(state: TeamState, member: string, role: string | null): void {
  if (ownersAfter(state, member, role) === 0)
    refuse("the team must keep at least one owner");
}

function applyAdd(
  state: TeamState,
  author: string,
  body: Extract<EntryBody, { kind: "add" }>
) {
  requireRole(state, body.role);
  requireManager(state, author, [body.role]);
  requireMemberRecord(body.member);

  if (state.members.has(body.member.member))
    refuse(`${body.member.member} is already a member`);

  state.members.set(body.member.member, { ...body.member, role: body.role });
}

function applyRemove(state: TeamState, author: string, member: string) {
  const target = requireMember(state, member);
  requireManager(state, author, [target.role]);
  requireOwnerLeft(state, member, null);

  state.members.delete(member);
}

function applyRole(
  state: TeamState,
  author: string,
  body: Extract<EntryBody, { kind: "role" }>
) {
  const target = requireMember(state, body.member);
  requireRole(state, body.role);
  requireManager(state, author, [target.role, body.role]);
  requireOwnerLeft(state, body.member, body.role);

  target.role = body.role;
}

function applyDefineRole(
  state: TeamState,
  author: string,
  body: Extract<EntryBody, { kind: "define-role" }>
) {
  if (!can(state, author, "manage-roles")) refuse(`${author} may not define roles`);

  if (body.role === "owner") refuse("the owner role cannot be redefined");

  const unknown = body.permissions.filter((p) => !PERMISSIONS.includes(p));
  if (unknown.length) refuse(`unknown permission ${unknown.join(", ")}`);

  state.roles.set(body.role, [...new Set(body.permissions)]);
}

function applyEpoch(
  state: TeamState,
  author: string,
  body: Extract<EntryBody, { kind: "epoch" }>
) {
  if (!can(state, author, "rotate")) refuse(`${author} may not start a team key`);

  if (!EPOCH_ID.test(String(body.eid))) refuse("a team key id must be 32 hex digits");

  if (state.epochs.some((e) => e.eid === body.eid))
    refuse(`team key ${body.eid} already exists`);

  state.epochs.push({ eid: body.eid, commit: body.commit });
}

/** Applies one entry after genesis, or throws LogRuleError saying why it is not allowed. */
export function applyEntry(state: TeamState, author: string, body: EntryBody): void {
  requireMember(state, author);

  switch (body.kind) {
    case "genesis":
      refuse("genesis can only be the first entry");
      break;
    case "add":
      applyAdd(state, author, body);
      break;
    case "remove":
      applyRemove(state, author, body.member);
      break;
    case "role":
      applyRole(state, author, body);
      break;
    case "define-role":
      applyDefineRole(state, author, body);
      break;
    case "epoch":
      applyEpoch(state, author, body);
      break;
  }
}

export function cloneState(state: TeamState): TeamState {
  return {
    name: state.name,
    members: new Map([...state.members].map(([id, m]) => [id, { ...m }])),
    roles: new Map([...state.roles].map(([role, p]) => [role, [...p]])),
    epochs: [...state.epochs],
  };
}
