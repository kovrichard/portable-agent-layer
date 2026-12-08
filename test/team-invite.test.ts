import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { reload } from "../src/core/settings";
import { type StoreConfig, setupAccount, storeFor } from "../src/sync/account";
import {
  approveByPin,
  createInvite,
  decodeInvite,
  encodeInvite,
  joinIfApproved,
  pendingRequests,
  pinOf,
  requestJoin,
} from "../src/team/invite";
import { memberRecord } from "../src/team/log";
import {
  changeTeam,
  createTeamHere,
  currentLog,
  myIdentity,
} from "../src/team/membership";
import { teamEvents } from "../src/team/team-bronze";
import { testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

let dir: string;
let teamStore: StoreConfig;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(dir, "audit");
  reload();
  teamStore = { kind: "dir", path: resolve(dir, "team-store") };
});

async function alexTeam() {
  const alex = resolve(dir, "alex");
  await setupAccount(alex, { kind: "dir", path: resolve(dir, "alex-store") });
  const log = await createTeamHere(alex, teamStore, "acmecorp");

  return { alex, team: log.team };
}

const PIN = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

describe("joining by invite", () => {
  test("invite, request, PIN, approve, join: no personal sync needed, and both sides audited in team bronze", async () => {
    const { alex, team } = await alexTeam();
    const code = await createInvite(alex, "reader");
    const nora = resolve(dir, "nora");

    const asked = await requestJoin(nora, code);
    if (!("pin" in asked)) throw new Error("expected a pending request");
    expect(asked).toEqual({ pin: expect.stringMatching(PIN), team: "acmecorp" });
    await expect(joinIfApproved(nora)).rejects.toThrow(
      `Your join request waits for an admin: read them your PIN ${asked.pin}, then run pal cli team sync again`
    );

    const noraId = (await myIdentity(nora)).member;
    expect(await pendingRequests(alex)).toEqual([
      { pin: asked.pin, member: noraId, role: "reader", invite: decodeInvite(code).id },
    ]);
    await expect(approveByPin(alex, "AAAA-AAAA")).rejects.toThrow(
      "No join request has PIN AAAA-AAAA"
    );
    const approved = await approveByPin(alex, asked.pin.toLowerCase().replace("-", " "));
    expect(approved.member).toBe(noraId);
    expect((await currentLog(alex)).state.members.get(noraId)?.role).toBe("reader");
    expect(await pendingRequests(alex)).toEqual([]);

    expect(await joinIfApproved(nora)).toEqual({ joined: "acmecorp", members: 2 });
    expect(await joinIfApproved(nora)).toBeNull();
    expect(
      teamEvents(alex, team).map((e) => [e.type, e.fields.member ?? e.fields.role])
    ).toEqual([
      ["invite_created", "reader"],
      ["join_approved", noraId],
    ]);
    expect(JSON.stringify(teamEvents(alex, team))).not.toContain(
      decodeInvite(code).secret
    );
  });

  test("an invite is single use, expires after a day, and must be an invite", async () => {
    const { alex } = await alexTeam();
    const code = await createInvite(alex, "writer");
    const tomorrow = new Date(Date.now() + 86_400_000 + 1000);

    await expect(requestJoin(resolve(dir, "late"), code, tomorrow)).rejects.toThrow(
      "This invite has expired: ask the admin for a fresh one"
    );
    await requestJoin(resolve(dir, "nora"), code);
    expect(await requestJoin(resolve(dir, "nora"), code)).toMatchObject({
      team: "acmecorp",
    });
    await expect(requestJoin(resolve(dir, "sam"), code)).rejects.toThrow(
      "This invite was already used: ask the admin for a fresh one"
    );
    await expect(requestJoin(resolve(dir, "sam"), "pal1-garbage")).rejects.toThrow(
      "This is not a team invite"
    );
    await expect(requestJoin(resolve(dir, "sam"), "hello")).rejects.toThrow(
      "This is not a team invite"
    );
    expect(await pendingRequests(alex, tomorrow)).toEqual([]);
  });

  test("keys swapped into a request in the store do not show, and a stolen code gives a different PIN", async () => {
    const { alex } = await alexTeam();
    const code = await createInvite(alex, "writer");
    const invite = decodeInvite(code);
    const nora = await requestJoin(resolve(dir, "nora"), code);
    const store = storeFor(teamStore);
    const name = `join/${invite.id}`;
    const request = JSON.parse(
      new TextDecoder().decode((await store.get(name)) ?? new Uint8Array())
    );
    const [mallory] = testIdentities(1);

    await store.put(
      name,
      new TextEncoder().encode(
        JSON.stringify({ ...request, member: memberRecord(mallory) })
      )
    );
    expect(await pendingRequests(alex)).toEqual([]);
    expect(pinOf(invite.secret, memberRecord(mallory))).not.toBe(
      "pin" in nora ? nora.pin : ""
    );
  });

  test("only a role that may manage members can invite, and only to a role that exists", async () => {
    const { alex } = await alexTeam();
    const nora = resolve(dir, "nora");
    await changeTeam(alex, {
      kind: "add",
      member: memberRecord(await myIdentity(nora)),
      role: "writer",
    });
    expect(await requestJoin(nora, await createInvite(alex, "writer"))).toEqual({
      joined: "acmecorp",
      members: 2,
    });

    await expect(createInvite(nora, "reader")).rejects.toThrow(
      "Your role cannot invite: it needs manage-members"
    );
    await expect(createInvite(resolve(dir, "nobody"), "reader")).rejects.toThrow(
      "This machine is in no team"
    );
    await expect(createInvite(alex, "boss")).rejects.toThrow("unknown role boss");
    const forged = encodeInvite({
      ...decodeInvite(await createInvite(alex, "writer")),
      id: "f".repeat(32),
    });
    await expect(requestJoin(resolve(dir, "sam"), forged)).resolves.toMatchObject({
      team: "acmecorp",
    });
    expect((await pendingRequests(alex)).map((r) => r.invite)).not.toContain(
      "f".repeat(32)
    );
  });
});
