import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, eventsSince } from "../src/bronze/events";
import { retractedKeys } from "../src/bronze/team-streams";
import { reload } from "../src/core/settings";
import {
  joinAccount,
  type StoreConfig,
  setupAccount,
  storeFor,
} from "../src/sync/account";
import { readTeamConfig } from "../src/team/config";
import { appendEntry, logName, memberRecord, readLog } from "../src/team/log";
import {
  changeTeam,
  createTeamHere,
  currentLog,
  joinTeamHere,
  memberLines,
  myIdentity,
  repairHere,
  retractHere,
  syncTeam,
} from "../src/team/membership";
import { RetractError } from "../src/team/retract";
import { statusLines, teamStatus } from "../src/team/status";
import { appendTeamEvent, streamFile, teamEvents } from "../src/team/team-bronze";
import { removeOnceReleased } from "./lib/remove-once-released";
import { freshTestDir } from "./lib/test-home";

let dir: string;
let teamStore: StoreConfig;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(dir, "audit");
  reload();
  teamStore = { kind: "dir", path: resolve(dir, "team-store") };
});

/** A person with a home and their own personal sync store. */
async function person(name: string): Promise<string> {
  const home = resolve(dir, name);
  await setupAccount(home, { kind: "dir", path: resolve(dir, `${name}-store`) });

  return home;
}

async function memberOf(home: string) {
  return memberRecord(await myIdentity(home));
}

/** alex owns the team; nora is added with the given role and joins. */
async function teamWithNora(role = "writer") {
  const alex = await person("alex");
  const nora = await person("nora");
  const created = await createTeamHere(alex, teamStore, "acmecorp");
  await changeTeam(alex, { kind: "add", member: await memberOf(nora), role });
  await joinTeamHere(nora, teamStore, created.team);

  return { alex, nora, team: created.team, noraId: (await myIdentity(nora)).member };
}

const wrapsTo = async (member: string) =>
  (await storeFor(teamStore).list("epoch/")).filter((n) => n.endsWith(`/to/${member}`));

const teamLogEvents = () =>
  eventsSince("team_log", new Date(0)).map((e) => ({
    action: e.action,
    member: e.member,
    n: e.n,
  }));

describe("before a team exists", () => {
  test("without a personal sync, the identity lives on this machine, readable by its owner only", async () => {
    const home = resolve(dir, "solo");
    const first = await myIdentity(home);
    const file = resolve(home, "state", "team", "identity.json");

    expect(await myIdentity(home)).toEqual(first);
    expect(statSync(file).mode & 0o077).toBe(process.platform === "win32" ? 0o066 : 0);
    expect(teamLogEvents()).toEqual([]);
    expect(
      eventsSince("team_identity", new Date(0)).map((e) => [e.action, e.member])
    ).toEqual([["created on this machine", first.member]]);
  });

  test("a personal sync set up later takes in the machine identity, so the member stays the same", async () => {
    const home = resolve(dir, "solo");
    const before = await myIdentity(home);
    const store = { kind: "dir" as const, path: resolve(dir, "solo-store") };
    const recovery = await setupAccount(home, store);

    expect((await myIdentity(home)).member).toBe(before.member);
    const otherMachine = resolve(dir, "solo-laptop");
    await joinAccount(otherMachine, store, recovery);
    expect((await myIdentity(otherMachine)).member).toBe(before.member);
    expect(eventsSince("team_identity", new Date(0)).map((e) => e.action)).toEqual([
      "created on this machine",
      "moved to personal sync",
    ]);
  });

  test("a machine identity that differs from the synced one is refused, naming both", async () => {
    const store = { kind: "dir" as const, path: resolve(dir, "alex-store") };
    const synced = resolve(dir, "alex");
    const recovery = await setupAccount(synced, store);
    const syncedId = (await myIdentity(synced)).member;
    const home = resolve(dir, "second");
    const local = (await myIdentity(home)).member;
    await joinAccount(home, store, recovery);

    await expect(myIdentity(home)).rejects.toThrow(
      `This machine's team identity (member ${local}) differs from the one in your personal sync (member ${syncedId})`
    );
  });

  test("a machine in no team says how to make or join one", async () => {
    const alex = await person("alex");

    await expect(currentLog(alex)).rejects.toThrow(
      "This machine is in no team: pal cli team create or join"
    );
    await expect(syncTeam(alex)).rejects.toThrow("This machine is in no team");
    await expect(repairHere(alex)).rejects.toThrow("This machine is in no team");
  });
});

describe("creating and joining", () => {
  test("create starts a team key, pins the head and records the genesis", async () => {
    const alex = await person("alex");
    const log = await createTeamHere(alex, teamStore, "acmecorp");
    const me = await myIdentity(alex);

    expect(log.state.name).toBe("acmecorp");
    expect(log.state.epochs).toHaveLength(1);
    expect(log.head.n).toBe(1);
    expect(readTeamConfig(alex)).toEqual({
      team: log.team,
      store: teamStore,
      head: log.head,
      member: me.member,
    });
    expect(teamLogEvents()).toEqual([{ action: "genesis", member: me.member, n: 0 }]);
    await expect(createTeamHere(alex, teamStore, "again")).rejects.toThrow(
      "This machine is already in a team"
    );
  });

  test("join refuses someone not yet added, then pins the head once they are", async () => {
    const alex = await person("alex");
    const nora = await person("nora");
    const { team } = await createTeamHere(alex, teamStore, "acmecorp");

    await expect(joinTeamHere(nora, teamStore, team)).rejects.toThrow(
      `You are not a member of ${team} yet. Send an admin your public keys: pal cli team identity --json`
    );
    expect(readTeamConfig(nora)).toBeNull();

    const added = await changeTeam(alex, {
      kind: "add",
      member: await memberOf(nora),
      role: "reader",
    });
    const joined = await joinTeamHere(nora, teamStore, team);
    const noraId = (await myIdentity(nora)).member;

    expect(joined.head).toEqual(added.head);
    expect(readTeamConfig(nora)?.head).toEqual(added.head);
    expect(teamLogEvents().slice(1)).toEqual([
      { action: "add", member: noraId, n: 2 },
      { action: "join", member: noraId, n: 2 },
    ]);
    await expect(joinTeamHere(nora, teamStore, team)).rejects.toThrow(
      "This machine is already in a team"
    );
  });

  test("a new reader receives every key the team already has", async () => {
    const alex = await person("alex");
    await createTeamHere(alex, teamStore, "acmecorp");
    const nora = await person("nora");
    const noraId = (await myIdentity(nora)).member;

    expect(await wrapsTo(noraId)).toEqual([]);
    await changeTeam(alex, { kind: "add", member: await memberOf(nora), role: "reader" });
    expect(await wrapsTo(noraId)).toHaveLength(1);
  });
});

describe("changing the team", () => {
  test("removing a writer replaces the key and pins where their stream stood", async () => {
    const { alex, nora, team, noraId } = await teamWithNora();
    appendTeamEvent(nora, { team, member: noraId }, "note", {}, { text: "mine" });
    expect((await syncTeam(nora)).pushed).toBe(1);

    const log = await changeTeam(alex, { kind: "remove", member: noraId });
    const removal = log.entries.find((e) => e.body.kind === "remove")?.body;

    expect(log.state.members.has(noraId)).toBe(false);
    expect(log.state.epochs).toHaveLength(2);
    expect(log.entries.at(-1)?.body.kind).toBe("epoch");
    expect(await wrapsTo(noraId)).toHaveLength(1);
    expect(removal && "streams" in removal && Object.keys(removal.streams ?? {})).toEqual(
      [noraId]
    );
    expect(
      Object.values((removal as { streams: Record<string, object> }).streams[noraId])
    ).toEqual([expect.objectContaining({ seq: 1 })]);
    expect(readTeamConfig(alex)?.head).toEqual(log.head);
    expect(teamLogEvents().map((e) => e.action)).toEqual([
      "genesis",
      "add",
      "join",
      "remove",
      "epoch",
    ]);
  });

  test("each change lands in bronze with who and which role, and taking publish snapshots the loser's lines", async () => {
    const { alex, nora, team, noraId } = await teamWithNora("reader");
    const entry = (log: Awaited<ReturnType<typeof changeTeam>>, kind: string) =>
      log.entries.findLast((e) => e.body.kind === kind)?.body as Record<string, unknown>;

    await changeTeam(alex, {
      kind: "define-role",
      role: "pub",
      permissions: ["read", "write", "publish"],
    });
    await changeTeam(alex, { kind: "role", member: noraId, role: "pub" });
    appendTeamEvent(nora, { team, member: noraId }, "note", {}, { text: "mine" });
    await syncTeam(nora);
    const redefined = await changeTeam(alex, {
      kind: "define-role",
      role: "pub",
      permissions: ["read", "write"],
    });
    const demoted = await changeTeam(alex, {
      kind: "role",
      member: noraId,
      role: "reader",
    });
    await changeTeam(alex, { kind: "remove", member: noraId });

    expect(Object.keys(entry(redefined, "define-role").snapshot as object)).toEqual([
      noraId,
    ]);
    expect(
      Object.values((entry(redefined, "define-role").snapshot as never)[noraId])
    ).toEqual([1]);
    expect(entry(redefined, "define-role").streams).toBeUndefined();
    expect(entry(demoted, "role").snapshot).toBeUndefined();
    expect(Object.keys(entry(demoted, "role").streams as object)).toEqual([noraId]);
    const alexId = (await myIdentity(alex)).member;
    expect(
      eventsSince("team_log", new Date(0)).map((e) => [e.action, e.member, e.role, e.n])
    ).toEqual([
      ["genesis", alexId, undefined, 0],
      ["add", noraId, "reader", 2],
      ["join", noraId, undefined, 2],
      ["define-role", undefined, "pub", 3],
      ["role", noraId, "pub", 4],
      ["define-role", undefined, "pub", 5],
      ["role", noraId, "reader", 6],
      ["remove", noraId, undefined, 7],
      ["epoch", alexId, undefined, 8],
    ]);
  });

  test("a change that takes nothing records no snapshot", async () => {
    const { alex, noraId } = await teamWithNora("reader");
    const log = await changeTeam(alex, { kind: "role", member: noraId, role: "writer" });

    expect(log.entries.at(-1)?.body).toEqual({
      kind: "role",
      member: noraId,
      role: "writer",
    });
    expect(log.state.epochs).toHaveLength(1);
  });

  test("taking read is refused to an author who cannot rotate the key", async () => {
    const { alex, noraId } = await teamWithNora("reader");
    await changeTeam(alex, {
      kind: "define-role",
      role: "hr",
      permissions: ["read", "manage-members"],
    });
    const carol = await person("carol");
    await changeTeam(alex, { kind: "add", member: await memberOf(carol), role: "hr" });
    await joinTeamHere(carol, teamStore, readTeamConfig(alex)?.team as string);

    await expect(changeTeam(carol, { kind: "remove", member: noraId })).rejects.toThrow(
      "This change takes read from someone, which replaces the team key; your role cannot rotate it"
    );
    expect((await currentLog(alex)).state.members.has(noraId)).toBe(true);
  });

  test("a sync by someone who may rotate replaces a key a removed reader still holds", async () => {
    const { alex, noraId } = await teamWithNora("reader");
    const before = await currentLog(alex);
    await appendEntry(storeFor(teamStore), before, await myIdentity(alex), {
      kind: "remove",
      member: noraId,
    });

    const result = await syncTeam(alex);
    const after = await currentLog(alex);

    expect(after.state.epochs).toHaveLength(2);
    expect(readTeamConfig(alex)?.head).toEqual(after.head);
    expect(result.rejected).toEqual([]);
    expect(eventsSince("team_sync", new Date(0)).at(-1)).toMatchObject({
      team: after.team,
      pushed: 0,
      pulled: 0,
      rejected: 0,
      gaps: 0,
    });
    expect(teamLogEvents().at(-1)).toMatchObject({ action: "epoch", n: after.head.n });
  });

  test("a reader's sync leaves an outlived key for someone who may rotate", async () => {
    const alex = await person("alex");
    const { team } = await createTeamHere(alex, teamStore, "acmecorp");
    const [nora, sam] = [await person("nora"), await person("sam")];

    for (const home of [nora, sam])
      await changeTeam(alex, {
        kind: "add",
        member: await memberOf(home),
        role: "reader",
      });
    await joinTeamHere(nora, teamStore, team);
    const log = await currentLog(alex);
    await appendEntry(storeFor(teamStore), log, await myIdentity(alex), {
      kind: "remove",
      member: (await myIdentity(sam)).member,
    });

    await syncTeam(nora);
    expect((await currentLog(nora)).state.epochs).toHaveLength(1);
  });
});

describe("reading and repairing", () => {
  test("currentLog moves the pin to the newest head", async () => {
    const { alex, nora, noraId } = await teamWithNora("reader");
    const pinned = readTeamConfig(nora)?.head;
    await changeTeam(alex, { kind: "role", member: noraId, role: "writer" });

    const log = await currentLog(nora);
    expect(log.head.n).toBe((pinned?.n ?? 0) + 1);
    expect(readTeamConfig(nora)?.head).toEqual(log.head);
  });

  test("repair puts back a deleted log entry and records how many it restored", async () => {
    const { alex, team } = await teamWithNora();
    const store = storeFor(teamStore);
    const entry = (await store.get(logName(1))) as Uint8Array;
    await store.put(logName(1), new Uint8Array());

    const restored = await repairHere(alex);
    expect(restored).toContain(logName(1));
    expect(Buffer.from((await store.get(logName(1))) ?? [])).toEqual(Buffer.from(entry));
    expect(eventsSince("team_sync", new Date(0)).at(-1)).toMatchObject({
      team,
      repaired: restored.length,
    });
    expect((await readLog(store, team)).head.n).toBeGreaterThan(1);
  });

  test("repair restores an unreadable manifest and an altered segment, and leaves a signed manifest to the checks", async () => {
    const { nora, team, noraId } = await teamWithNora();
    appendTeamEvent(nora, { team, member: noraId }, "note", {}, { text: "mine" });
    await syncTeam(nora);
    const store = storeFor(teamStore);
    const names = await store.list("seg/");
    const manifest = names.find((n) => n.endsWith("/manifest")) as string;
    const segment = names.find((n) => !n.endsWith("/manifest")) as string;
    const put = (name: string, value: unknown) =>
      store.put(name, new TextEncoder().encode(JSON.stringify(value)));

    expect(await repairHere(nora)).toEqual([]);

    for (const broken of [
      { manifest: "m" },
      { sig: "s" },
      { manifest: 1, sig: "s" },
      null,
    ]) {
      await put(manifest, broken);
      expect(await repairHere(nora)).toEqual([manifest]);
    }

    await store.put(manifest, new TextEncoder().encode("{not json"));
    expect(await repairHere(nora)).toEqual([manifest]);

    await put(manifest, { manifest: "m", sig: "s" });
    await put(segment, { altered: true });
    expect(await repairHere(nora)).toEqual([segment]);
  });

  test("memberLines marks this person and shows each role", async () => {
    const { alex, nora, noraId } = await teamWithNora("reader");
    const log = await currentLog(nora);
    const alexId = (await myIdentity(alex)).member;

    expect(memberLines(log.state, noraId)).toEqual([
      `${alexId}  owner`,
      `${noraId}  reader  (you)`,
    ]);
  });
});

describe("team status", () => {
  test("shows the key, members by role, and each item the last sync refused or found missing", async () => {
    const { alex, nora, team, noraId } = await teamWithNora();
    appendTeamEvent(nora, { team, member: noraId }, "note", {}, { text: "mine" });
    await syncTeam(nora);
    const store = storeFor(teamStore);
    const [segment] = (await store.list(`seg/${noraId}/`)).filter(
      (n) => !n.endsWith("/manifest")
    );
    removeOnceReleased(
      resolve(teamStore.kind === "dir" ? teamStore.path : "", ...segment.split("/"))
    );
    await store.put("seg/rogue/stream/manifest", new TextEncoder().encode("{}"));
    const otherStream = `seg/${noraId}/${"0".repeat(32)}/manifest`;
    await store.put(otherStream, new TextEncoder().encode("not json"));

    await syncTeam(alex);
    const log = await currentLog(alex);
    const status = teamStatus(log);

    expect(status).toMatchObject({
      team,
      entry: log.head.n,
      epoch: log.state.epochs.at(-1)?.eid,
      roles: { owner: 1, writer: 1 },
      splitView: [],
    });
    expect(status.lastSync?.refused.sort()).toEqual(
      [
        `${otherStream}: not a manifest`,
        "seg/rogue/stream/manifest: not a stream id",
      ].sort()
    );
    expect(status.lastSync?.missing).toEqual([expect.stringContaining(segment)]);
    expect(statusLines(status)).toEqual(
      expect.arrayContaining([
        "Members: 1 owner, 1 writer",
        "  refused seg/rogue/stream/manifest: not a stream id",
        expect.stringMatching(/^ {2}missing .*\(pal cli team repair\)$/),
      ])
    );
  });

  test("a refusal that names a fork of the log raises the split-view alarm", async () => {
    const { alex, team } = await teamWithNora();
    appendEvent(
      "team_sync",
      { team, pushed: 0, pulled: 0, rejected: 1, gaps: 0 },
      {
        content: {
          refused: ["seg/a/b/manifest: signed on a fork of the log"],
          missing: [],
        },
      }
    );
    const status = teamStatus(await currentLog(alex));

    expect(status.splitView).toEqual(["seg/a/b/manifest: signed on a fork of the log"]);
    expect(statusLines(status)).toContainEqual(expect.stringMatching(/^Split view/));
  });

  test("without a sync in the last 30 days it says how to run one", async () => {
    const { alex } = await teamWithNora();
    const status = teamStatus(await currentLog(alex));

    expect(status.lastSync).toBeNull();
    expect(statusLines(status)).toContain(
      "No team sync in the last 30 days (pal cli team sync)"
    );
  });
});

describe("retracting a shared event", () => {
  const ids = (home: string, team: string, type = "decision") =>
    teamEvents(home, team, [type]).map((e) => e.id);

  test("hides it from every member after their sync, keeps the line, and audits it", async () => {
    const { alex, nora, team, noraId } = await teamWithNora();
    const shared = appendTeamEvent(nora, { team, member: noraId }, "decision", {}, {});
    await syncTeam(nora);
    await syncTeam(alex);
    expect(ids(alex, team)).toEqual([shared.id]);

    await retractHere(nora, shared.id);
    expect(ids(nora, team)).toEqual([]);
    await syncTeam(nora);
    await syncTeam(alex);

    expect(ids(alex, team)).toEqual([]);
    expect(teamEvents(alex, team, ["retracted"])).toEqual([
      expect.objectContaining({
        member: noraId,
        fields: { event: shared.id, type: "decision" },
      }),
    ]);
    const held = readFileSync(streamFile(alex, team, noraId, shared.stream), "utf-8");
    expect(held).toContain(shared.id);
    expect(eventsSince("team_retract", new Date(0)).at(-1)).toMatchObject({
      team,
      event: shared.id,
      eventType: "decision",
    });
  });

  test("only your own event, once, and never a join record or a team skill", async () => {
    const { alex, nora, team, noraId } = await teamWithNora();
    const alexId = (await myIdentity(alex)).member;
    const hers = appendTeamEvent(nora, { team, member: noraId }, "decision", {}, {});
    const invite = appendTeamEvent(alex, { team, member: alexId }, "invite_created", {});
    const skill = appendTeamEvent(alex, { team, member: alexId }, "skill_published", {});
    await syncTeam(nora);
    await syncTeam(alex);

    await expect(retractHere(alex, hers.id)).rejects.toThrow(
      /No shared event .* of yours/
    );
    await expect(retractHere(alex, invite.id)).rejects.toThrow(/part of a join/);
    await expect(retractHere(alex, skill.id)).rejects.toThrow(/team skill unpublish/);
    await retractHere(nora, hers.id);
    await expect(retractHere(nora, hers.id)).rejects.toThrow(RetractError);
  });

  test("someone else's retraction hides nothing", () => {
    const decision = { type: "decision", member: "nora", fields: {} };
    const forged = { type: "retracted", member: "alex", fields: { event: "e1" } };
    const own = { type: "retracted", member: "nora", fields: { event: "e2" } };

    expect([...retractedKeys([decision, forged, own])]).toEqual(["alex:e1", "nora:e2"]);
  });
});
