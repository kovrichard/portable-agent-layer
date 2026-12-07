/**
 * pal cli team — end-to-end encrypted team memory (epic 337d). Each person is
 * one member, whatever number of machines they sync.
 */

import { readFileSync } from "node:fs";
import { palHome, toPath } from "../core/paths";
import { storeConfigOf } from "../sync/account";
import { TeamKeyError } from "../team/epoch";
import { memberId, type PublicIdentity, publicIdentity } from "../team/identity";
import { LogError } from "../team/log";
import {
  LogRuleError,
  type Member,
  PERMISSIONS,
  type Permission,
} from "../team/log-rules";
import {
  changeTeam,
  createTeamHere,
  currentLog,
  joinTeamHere,
  memberLines,
  myIdentity,
  repairHere,
  syncTeam,
  TeamError,
} from "../team/membership";
import type { StreamsResult } from "../team/streams";
import { TeamPublishError } from "../team/team-bronze";
import { group, leaf, UsageError } from "../tools/lib/command";

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

const USER_FACING = [TeamError, LogError, LogRuleError, TeamKeyError, TeamPublishError];

/** Team failures are the user's to act on, so they print as usage errors, not stack traces. */
async function asUsage<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (USER_FACING.some((kind) => err instanceof kind))
      throw new UsageError((err as Error).message);
    throw err;
  }
}

function storeOf(where: string | undefined) {
  if (!where)
    throw new UsageError("Pass --store <where>: a folder or s3://<bucket>/<prefix>");

  return storeConfigOf(where, toPath);
}

function printIdentity(mine: PublicIdentity, json: boolean | undefined): void {
  if (!json) {
    console.log(`Member ${mine.member}`);
    console.log("Keys: X-Wing (X25519 + ML-KEM-768), Ed25519 + ML-DSA-65");

    return;
  }

  console.log(
    JSON.stringify({
      member: mine.member,
      kemPublicKey: b64(mine.kemPublicKey),
      signingPublicKey: b64(mine.signingPublicKey),
    })
  );
}

function parseMember(text: string, source: string): Member {
  try {
    return JSON.parse(text) as Member;
  } catch {
    throw new UsageError(
      `${source} is not the JSON that pal cli team identity --json prints`
    );
  }
}

/** A newcomer's `team identity --json`, refused when its member id does not match its key. */
function readMember(source: string): Member {
  const text =
    source === "-" ? readFileSync(0, "utf-8") : readFileSync(toPath(source), "utf-8");
  const parsed = parseMember(text, source);
  const key = new Uint8Array(Buffer.from(parsed.signingPublicKey ?? "", "base64"));

  if (!parsed.kemPublicKey || memberId(key) !== parsed.member)
    throw new UsageError(`${source}: the member id does not match its signing key`);

  return parsed;
}

const STORE = {
  type: "string",
  value: "<where>",
  description:
    "The team's store: a folder or s3://<bucket>/<prefix>?profile=<aws profile>",
} as const;

const ROLE = {
  type: "string",
  value: "<role>",
  description: "owner, admin, writer, reader or a defined role",
} as const;

const identityLeaf = leaf({
  summary: "Show your member id, creating your post-quantum identity on first use",
  details:
    "The identity is sealed by your sync account key and kept in your personal store, so all your machines are one member.",
  options: { json: { type: "boolean", description: "Print the public keys as JSON" } },
  run: async ({ values }) => {
    const mine = await asUsage(() => myIdentity(palHome()));
    printIdentity(publicIdentity(mine), values.json);
  },
});

const createLeaf = leaf({
  summary: "Start a team in an empty store, with you as its owner",
  args: "<name>",
  options: { store: STORE },
  run: async ({ values, positionals }) => {
    const name = positionals.join(" ").trim();
    if (!name)
      throw new UsageError("Name the team: pal cli team create <name> --store <where>");
    const log = await asUsage(() =>
      createTeamHere(palHome(), storeOf(values.store), name)
    );
    console.log(`Team ${log.state.name} created: ${log.team}`);
    console.log(`Others join with: pal cli team join --team ${log.team} --store <where>`);
  },
});

const joinLeaf = leaf({
  summary: "Join a team an admin has added you to",
  options: {
    store: STORE,
    team: { type: "string", value: "<id>", description: "The team id" },
  },
  run: async ({ values }) => {
    if (!values.team)
      throw new UsageError("Pass --team <id>, as the team's admin gave it");
    const team = values.team;
    const log = await asUsage(() => joinTeamHere(palHome(), storeOf(values.store), team));
    console.log(`Joined ${log.state.name} (${log.state.members.size} members)`);
  },
});

const addLeaf = leaf({
  summary: "Add a person from their `pal cli team identity --json`",
  details:
    "Confirm the member id with the person over another channel before adding them: whoever handed you the file could have swapped it.",
  args: "<file|->",
  options: { role: ROLE },
  run: async ({ values, positionals }) => {
    const member = readMember(positionals[0] ?? "-");
    const role = values.role ?? "writer";
    await asUsage(() => changeTeam(palHome(), { kind: "add", member, role }));
    console.log(`Added ${member.member} as ${role}`);
  },
});

const removeLeaf = leaf({
  summary: "Remove a member from the team",
  args: "<member>",
  run: async ({ positionals }) => {
    const member = positionals[0] ?? "";
    await asUsage(() => changeTeam(palHome(), { kind: "remove", member }));
    console.log(`Removed ${member}`);
  },
});

const roleLeaf = leaf({
  summary: "Give a member another role",
  args: "<member> <role>",
  run: async ({ positionals }) => {
    const [member = "", role = ""] = positionals;
    await asUsage(() => changeTeam(palHome(), { kind: "role", member, role }));
    console.log(`${member} is now ${role}`);
  },
});

const defineRoleLeaf = leaf({
  summary: "Define or change a role as a set of permissions (owners only)",
  details: `Permissions: ${PERMISSIONS.join(", ")}.`,
  args: "<role> <permission...>",
  run: async ({ positionals }) => {
    const [role = "", ...permissions] = positionals;
    await asUsage(() =>
      changeTeam(palHome(), {
        kind: "define-role",
        role,
        permissions: permissions as Permission[],
      })
    );
    console.log(`${role}: ${permissions.join(", ")}`);
  },
});

function printSync(result: StreamsResult): void {
  console.log(`Uploaded ${result.pushed} event(s), took in ${result.pulled}`);

  for (const line of result.rejected) console.log(`  refused ${line}`);

  for (const line of result.gaps) console.log(`  missing ${line} (pal cli team repair)`);
}

const syncLeaf = leaf({
  summary: "Upload this machine's team events and take in every other writer's",
  run: async () => {
    printSync(await asUsage(() => syncTeam(palHome())));
  },
});

const repairLeaf = leaf({
  summary:
    "Put back team objects that vanished from the store, from this machine's sealed copies",
  run: async () => {
    const restored = await asUsage(() => repairHere(palHome()));
    console.log(
      restored.length ? `Restored ${restored.length} object(s)` : "Nothing was missing"
    );
  },
});

const membersLeaf = leaf({
  summary: "List the members and their roles, from the verified log",
  run: async () => {
    const [log, me] = await asUsage(async () =>
      Promise.all([currentLog(palHome()), myIdentity(palHome())])
    );
    console.log(`${log.state.name} (${log.team}), log entry ${log.head.n}`);

    for (const line of memberLines(log.state, me.member)) console.log(`  ${line}`);
  },
});

export const teamCommand = group({
  summary: "End-to-end encrypted, post-quantum team memory",
  commands: {
    identity: identityLeaf,
    create: createLeaf,
    join: joinLeaf,
    add: addLeaf,
    remove: removeLeaf,
    role: roleLeaf,
    "define-role": defineRoleLeaf,
    members: membersLeaf,
    sync: syncLeaf,
    repair: repairLeaf,
  },
});
