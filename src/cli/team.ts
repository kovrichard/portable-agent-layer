/**
 * pal cli team — end-to-end encrypted team memory (epic 337d). Each person is
 * one member, whatever number of machines they sync.
 */

import { readFileSync } from "node:fs";
import { palHome, toPath } from "../core/paths";
import { type StoreConfig, storeConfigOf, storeWhere } from "../sync/account";
import { ensureS3Credentials } from "../sync/credential-setup";
import { finishJoinLine } from "../team/awaiting";
import { readTeamConfig } from "../team/config";
import { iamPolicyLines } from "../team/iam-policy";
import { type PublicIdentity, publicIdentity } from "../team/identity";
import {
  approveByPin,
  createInvite,
  type JoinOutcome,
  joinIfApproved,
  pendingRequests,
  requestJoin,
} from "../team/invite";
import { readKnownTeam } from "../team/known-team";
import { type Member, memberId, PERMISSIONS, type Permission } from "../team/log-rules";
import { memberNames } from "../team/member-names";
import {
  changeTeam,
  createTeamHere,
  currentLog,
  joinFromPersonalSync,
  joinTeamHere,
  leaveTeamHere,
  memberLines,
  myIdentity,
  repairHere,
  retractHere,
  syncTeam,
} from "../team/membership";
import { statusLines, teamStatus } from "../team/status";
import type { StreamsResult } from "../team/streams";
import { group, leaf, UsageError } from "../tools/lib/command";
import { askLine, terminalAsker } from "./ask-line";
import { asUsage } from "./team-errors";
import { ensureNameHere, nameLeaf } from "./team-name";
import { previewLeaf } from "./team-share";
import { publishHere, shareCommand } from "./team-share-commands";
import { agentCommand, printSkillRows, refreshSkills, skillCommand } from "./team-skill";

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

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
    "With a personal sync the identity is sealed by its account key and kept in your personal store, so all your machines are one member. Without one it stays on this machine and moves in once you set one up.",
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
      ensureS3Credentials(storeOf(values.store), terminalAsker()).then((store) =>
        createTeamHere(palHome(), store, name)
      )
    );
    console.log(`Team ${log.state.name} created: ${log.team}`);
    await ensureNameHere();
    console.log("Invite someone with: pal cli team invite");
  },
});

function printJoin(outcome: JoinOutcome): void {
  if ("joined" in outcome) {
    console.log(`Joined ${outcome.joined} (${outcome.members} members)`);

    return;
  }

  console.log(`Asked to join ${outcome.team}. Your PIN: ${outcome.pin}`);
  console.log("Read it to the admin; once they approve it, run: pal cli team sync");
}

/** Joins a team this person is already in, asking for the store's keys in a terminal when this machine has none. */
async function joinWithKeys(store: StoreConfig, team: string) {
  const log = await asUsage(() =>
    ensureS3Credentials(store, terminalAsker()).then((ready) =>
      joinTeamHere(palHome(), ready, team)
    )
  );
  console.log(`Joined ${log.state.name} (${log.state.members.size} members)`);
  await syncTeamHere();
}

async function joinKnownTeam() {
  const known = await asUsage(() => readKnownTeam(palHome()));
  if (!known)
    throw new UsageError(
      "Paste the admin's invite line, or pass --team <id> --store <where>"
    );
  await joinWithKeys(known.store, known.team);
}

const joinLeaf = leaf({
  summary: "Join a team with the line an admin's `pal cli team invite` printed",
  details:
    "The invite asks to join and prints a PIN for the admin to approve. Without an invite, --team and --store join a team an admin already added you to, and with neither it joins the team your personal sync names. A store without keys on this machine asks for them, hidden, in a terminal.",
  args: "[<invite>]",
  options: {
    store: STORE,
    team: { type: "string", value: "<id>", description: "The team id" },
  },
  run: async ({ values, positionals }) => {
    if (positionals[0]) {
      const code = positionals[0];
      printJoin(
        await asUsage(() =>
          requestJoin(palHome(), code, new Date(), (store) =>
            ensureS3Credentials(store, terminalAsker())
          )
        )
      );

      return;
    }

    if (!values.team) {
      await joinKnownTeam();

      return;
    }

    await joinWithKeys(storeOf(values.store), values.team);
  },
});

const leaveLeaf = leaf({
  summary: "Forget the team on this machine; your membership stays, so you can join back",
  details:
    "Nothing is deleted: the log, team bronze and the store stay, and you keep your role. It asks first; --yes skips the question.",
  options: { yes: { type: "boolean", description: "Leave without asking" } },
  run: async ({ values }) => {
    const config = readTeamConfig(palHome());
    if (!config) throw new UsageError("This machine is in no team");
    const answer = values.yes
      ? "y"
      : await askLine(`Leave team ${config.team} on this machine? (y/N) `);
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("Stayed in the team");

      return;
    }

    const left = await asUsage(() => leaveTeamHere(palHome()));
    console.log(`Left team ${left.team} on this machine; your membership is unchanged`);
    console.log(
      `Join back with: pal cli team join --team ${left.team} --store ${storeWhere(left.store)}`
    );
  },
});

const inviteLeaf = leaf({
  summary: "Print a one-line join command for a newcomer; single use, valid for a day",
  details:
    "Send the line to the person. Running it asks to join and shows them a PIN; approve it with pal cli team approve <pin> once they read it to you. The line holds no credentials.",
  options: { role: { ...ROLE, description: "The role they get (default writer)" } },
  run: async ({ values }) => {
    const code = await asUsage(() => createInvite(palHome(), values.role ?? "writer"));
    console.log(`pal cli team join ${code}`);
  },
});

const requestsLeaf = leaf({
  summary: "List join requests waiting for your approval, each with its PIN",
  run: async () => {
    const found = await asUsage(() => pendingRequests(palHome()));
    if (found.length === 0) {
      console.log("No join requests wait for approval");

      return;
    }

    for (const r of found) console.log(`  ${r.pin}  ${r.member}  as ${r.role}`);
    console.log("Ask the person for their PIN, then: pal cli team approve <pin>");
  },
});

const approveLeaf = leaf({
  summary: "Admit the person whose join request shows the PIN they read to you",
  args: "<pin>",
  run: async ({ positionals }) => {
    const pin = positionals.join("");
    const approved = await asUsage(() => approveByPin(palHome(), pin));
    console.log(
      `Added ${approved.member} as ${approved.role}; they finish with pal cli team sync`
    );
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
  summary:
    "Upload this machine's team events, take in every other writer's, then bring team skills up to date",
  run: async () => {
    const synced = await asUsage(() => joinFromPersonalSync(palHome()));
    if (synced && "needsKeys" in synced) {
      console.log(finishJoinLine(synced.needsKeys));

      return;
    }

    if (synced) console.log(`Joined ${synced.joined.state.name} from your personal sync`);
    const joined = await asUsage(() => joinIfApproved(palHome()));
    if (joined) printJoin(joined);
    await syncTeamHere();
  },
});

/**
 * Uploads and takes in team events, names a member who has no name yet once the
 * pull shows their other machines named none, then brings team skills up to date.
 */
export async function syncTeamHere(): Promise<void> {
  publishHere();
  printSync(await asUsage(() => syncTeam(palHome())));

  if (await ensureNameHere()) printSync(await asUsage(() => syncTeam(palHome())));
  printSkillRows(await asUsage(refreshSkills), { changesOnly: true });
}

const repairLeaf = leaf({
  summary:
    "Put back team objects that vanished from the store, from this machine's sealed copies",
  run: async () => {
    const restored = await asUsage(() => repairHere(palHome()));
    console.log(
      restored.length
        ? `Restored ${restored.length} object(s)`
        : "Nothing was missing or altered"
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

    const names = memberNames(palHome(), log.team);

    for (const line of memberLines(log.state, me.member, names)) console.log(`  ${line}`);
  },
});

const iamPolicyLeaf = leaf({
  summary:
    "Print the bucket policy for members: read, list and write, and delete refused",
  details:
    "PAL never deletes from a team store, so refusing delete costs a member nothing and stops a rogue member or a leaked key from wiping the log, a stream or a team key. PAL changes no IAM; the bucket admin applies the policy.",
  run: async () => {
    const config = readTeamConfig(palHome());
    if (!config) throw new UsageError("This machine is in no team");

    for (const line of await asUsage(() => iamPolicyLines(config.store)))
      console.log(line);
  },
});

const retractLeaf = leaf({
  summary: "Hide one of your own shared events from the team",
  details:
    "Writes a retraction into your stream; every member stops seeing the event once they sync. Nothing is deleted: the sealed copy stays in the store and in team bronze.",
  args: "<event-id>",
  run: async ({ positionals }) => {
    const [id = ""] = positionals;
    if (!id) throw new UsageError("Pass the id of one of your own shared events");
    await asUsage(() => retractHere(palHome(), id));
    console.log(`Retracted ${id}; members stop seeing it at their next team sync`);
  },
});

const statusLeaf = leaf({
  summary:
    "The team key, members by role, and what the last sync refused or found missing",
  run: async () => {
    const log = await asUsage(() => currentLog(palHome()));

    for (const line of statusLines(teamStatus(log))) console.log(line);
  },
});

export const teamCommand = group({
  summary: "End-to-end encrypted, post-quantum team memory",
  commands: {
    identity: identityLeaf,
    create: createLeaf,
    invite: inviteLeaf,
    join: joinLeaf,
    leave: leaveLeaf,
    requests: requestsLeaf,
    approve: approveLeaf,
    add: addLeaf,
    remove: removeLeaf,
    role: roleLeaf,
    "define-role": defineRoleLeaf,
    members: membersLeaf,
    name: nameLeaf,
    status: statusLeaf,
    "iam-policy": iamPolicyLeaf,
    retract: retractLeaf,
    sync: syncLeaf,
    repair: repairLeaf,
    skill: skillCommand,
    agent: agentCommand,
    preview: previewLeaf,
    share: shareCommand,
  },
});
