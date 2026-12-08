import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { type BlobStore, directoryStore } from "../src/sync/blob-store";
import { s3Store } from "../src/sync/s3-store";
import { epochKey, startEpoch, wrapEpochKey } from "../src/team/epoch";
import type { Identity } from "../src/team/identity";
import {
  appendEntry,
  createTeam,
  memberRecord,
  readLog,
  type TeamLog,
} from "../src/team/log";
import { cloneState } from "../src/team/log-rules";
import { sign } from "../src/team/pq";
import { repairTeam } from "../src/team/repair";
import { streamPins, syncStreams, type TeamContext } from "../src/team/streams";
import {
  readStreamsState,
  saveStreamsState,
  sealedCopy,
} from "../src/team/streams-state";
import { appendTeamEvent, TeamPublishError, teamEvents } from "../src/team/team-bronze";
import { fakeS3 } from "./lib/fake-s3";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

const server = fakeS3("bucket");
const S3_KEYS = { accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret" };
const encode = (text: string) => new TextEncoder().encode(text);

let dir: string;
let storeDir: string;
let store: BlobStore;
let owner: Identity;
let writer: Identity;
let reader: Identity;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(dir, "audit");
  reload();
  storeDir = resolve(dir, "team-store");
  store = directoryStore(storeDir);
  [owner, writer, reader] = testIdentities(3);
});

async function addWithKeys(log: TeamLog, who: Identity, role: string): Promise<TeamLog> {
  const next = await appendEntry(store, log, owner, {
    kind: "add",
    member: memberRecord(who),
    role,
  });

  for (const epoch of next.state.epochs)
    await wrapEpochKey(
      store,
      next,
      epoch.eid,
      await epochKey(store, next, owner, epoch),
      [memberRecord(who)]
    );

  return next;
}

async function team(): Promise<TeamLog> {
  const id = await createTeam(store, "acmecorp", owner);
  let log = await startEpoch(store, await readLog(store, id), owner);
  log = await addWithKeys(log, writer, "writer");

  return addWithKeys(log, reader, "reader");
}

let teamId = "";

async function ctx(home: string, me: Identity): Promise<TeamContext> {
  return { home: resolve(dir, home), store, log: await readLog(store, teamId), me };
}

async function setUp() {
  const log = await team();
  teamId = log.team;

  return log;
}

const say = (c: TeamContext, text: string) =>
  appendTeamEvent(
    c.home,
    { team: c.log.team, member: c.me.member },
    "note",
    {},
    { text }
  );

/** A segment file inside a stream folder; a stream id may itself end in eight digits. */
const isSegment = (path: string) => /[\\/]\d{8}$/.test(path);

describe("publishing and taking in", () => {
  test("a writer's events reach a colleague once, sealed in the store", async () => {
    await setUp();
    const alex = await ctx("alex", owner);
    say(alex, "decided: ship T6");
    say(alex, "ticket: write the report");

    expect((await syncStreams(alex)).pushed).toBe(2);
    const nora = await ctx("nora", writer);
    expect((await syncStreams(nora)).pulled).toBe(2);
    expect((await syncStreams(nora)).pulled).toBe(0);
    expect(teamEvents(nora.home, nora.log.team).map((e) => e.content?.text)).toEqual([
      "decided: ship T6",
      "ticket: write the report",
    ]);

    const segments = readdirSync(resolve(storeDir, "seg", owner.member), {
      recursive: true,
    });
    const sealed = segments
      .map(String)
      .filter(isSegment)
      .map((f) => readFileSync(resolve(storeDir, "seg", owner.member, f), "latin1"));
    expect(sealed.some((s) => s.includes("ship T6"))).toBe(false);
  });

  test("a segment that went up without its manifest is listed by the next sync", async () => {
    await setUp();
    const alex = await ctx("alex", owner);
    say(alex, "segment first");
    const manifestFails = {
      ...store,
      put: async (name: string, data: Uint8Array, options?: { ifAbsent?: boolean }) => {
        if (name.endsWith("/manifest")) throw new Error("connection reset");

        return store.put(name, data, options);
      },
    };
    await expect(syncStreams({ ...alex, store: manifestFails })).rejects.toThrow(
      "connection reset"
    );

    expect((await syncStreams(alex)).rejected).toEqual([]);
    expect((await syncStreams(await ctx("nora", writer))).pulled).toBe(1);
  });

  test("while a removed reader still holds the team key, writers keep their lines", async () => {
    const log = await setUp();
    await appendEntry(store, log, owner, { kind: "remove", member: reader.member });
    const nora = await ctx("nora", writer);
    say(nora, "not under the old key");

    const held = await syncStreams(nora);
    expect(held.pushed).toBe(0);
    expect(held.rejected.join()).toContain("team key");
    expect(await store.list(`seg/${writer.member}/`)).toEqual([]);
  });

  test("an upload survives a pull that fails after it, and the next sync uploads nothing twice", async () => {
    await setUp();
    const alex = await ctx("alex", owner);
    say(alex, "kept across a failed pull");
    const failingList = {
      ...store,
      list: async () => {
        throw new Error("network down");
      },
    };
    await expect(syncStreams({ ...alex, store: failingList })).rejects.toThrow(
      "network down"
    );
    expect(await store.list(`seg/${owner.member}/`)).toHaveLength(2);

    const again = await syncStreams(alex);
    expect(again.pushed).toBe(0);
    expect(await store.list(`seg/${owner.member}/`)).toHaveLength(2);
  });

  test("a sync killed after taking in lines, then run again, keeps each event once", async () => {
    await setUp();
    const alex = await ctx("alex", owner);
    say(alex, "one");
    say(alex, "two");
    await syncStreams(alex);
    const nora = await ctx("nora", writer);
    const before = readStreamsState(nora.home, teamId);
    await syncStreams(nora);
    saveStreamsState(nora.home, teamId, before);

    await syncStreams(nora);
    const ids = teamEvents(nora.home, teamId).map((e) => e.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  test("two machines of one person are two streams of the same member", async () => {
    await setUp();
    const laptop = await ctx("alex-laptop", owner);
    const desktop = await ctx("alex-desktop", owner);
    say(laptop, "from the laptop");
    say(desktop, "from the desktop");
    await syncStreams(laptop);
    await syncStreams(desktop);

    const nora = await ctx("nora", writer);
    expect((await syncStreams(nora)).pulled).toBe(2);
    expect(new Set(teamEvents(nora.home, nora.log.team).map((e) => e.stream)).size).toBe(
      2
    );
  });

  test("an event holding a credential is refused, and the refusal is audited", async () => {
    await setUp();
    const alex = await ctx("alex", owner);
    const key = `AKIA${"Q".repeat(16)}`;

    expect(() => say(alex, `deploy with ${key}`)).toThrow(TeamPublishError);
    expect(eventsSince("team_blocked", new Date(0)).map((e) => e.kinds)).toEqual([
      ["AWS access key"],
    ]);
    expect((await syncStreams(alex)).pushed).toBe(0);
  });
});

describe("what a reader refuses", () => {
  test("a stream from a member without write: their own sync keeps it, and a rogue upload is refused", async () => {
    await setUp();
    const viewer = await ctx("viewer", reader);
    say(viewer, "a reader trying to write");
    const own = await syncStreams(viewer);
    expect(own.pushed).toBe(0);
    expect(own.rejected.join()).toContain("your role cannot write");
    expect(await store.list(`seg/${reader.member}/`)).toEqual([]);

    const rogue = cloneState(viewer.log.state);
    (rogue.members.get(reader.member) as { role: string }).role = "writer";
    await syncStreams({ ...viewer, log: { ...viewer.log, state: rogue } });

    const result = await syncStreams(await ctx("nora", writer));
    expect(result.pulled).toBe(0);
    expect(result.rejected.join()).toContain("not a writer");
  });

  test("a segment swapped under its manifest, or a manifest replayed from before", async () => {
    await setUp();
    const alex = await ctx("alex", owner);
    say(alex, "one");
    await syncStreams(alex);
    const manifestPath = readdirSync(resolve(storeDir, "seg", owner.member), {
      recursive: true,
    })
      .map(String)
      .find((f) => f.endsWith("manifest")) as string;
    const oldManifest = readFileSync(
      resolve(storeDir, "seg", owner.member, manifestPath)
    );
    say(alex, "two");
    await syncStreams(alex);

    const nora = await ctx("nora", writer);
    expect((await syncStreams(nora)).pulled).toBe(2);
    await store.put(`seg/${owner.member}/${manifestPath}`, oldManifest);
    expect((await syncStreams(nora)).rejected.join()).toContain("rolled back");

    const fresh = await ctx("fresh", writer);
    const segment = manifestPath.replace("manifest", "00000001");
    await store.put(`seg/${owner.member}/${segment}`, new TextEncoder().encode("forged"));
    expect((await syncStreams(fresh)).rejected.join()).toContain(
      "does not match its manifest"
    );
  });

  test("each re-signed manifest that lies is refused with its reason, and a missing segment is a gap", async () => {
    await setUp();
    const alex = await ctx("alex", owner);
    say(alex, "one");
    await syncStreams(alex);
    say(alex, "two");
    await syncStreams(alex);
    const name = (await store.list(`seg/${owner.member}/`)).find((n) =>
      n.endsWith("/manifest")
    ) as string;
    const original = (await store.get(name)) as Uint8Array;
    const manifest = JSON.parse(JSON.parse(new TextDecoder().decode(original)).manifest);
    const resign = (changed: object, sig?: string) => {
      const text = JSON.stringify({ ...manifest, ...changed });
      const signature = Buffer.from(
        sign(owner.signing.secretKey, "pal-team-manifest/v1", encode(text))
      ).toString("base64");

      return encode(JSON.stringify({ manifest: text, sig: sig ?? signature }));
    };
    const freshSync = async () =>
      syncStreams(await ctx(`fresh-${crypto.randomUUID()}`, writer));
    const refusedWith = async (blob: Uint8Array, at = name) => {
      await store.put(name, original);
      await store.put(at, blob);

      return (await freshSync()).rejected;
    };
    const [seg1, seg2] = manifest.segments;
    const elsewhere = `seg/${owner.member}/${"0".repeat(32)}/manifest`;

    expect(await refusedWith(resign({}), elsewhere)).toContain(
      `${elsewhere}: names another place`
    );
    expect(await refusedWith(resign({ team: "0".repeat(32) }))).toContain(
      `${name}: names another place`
    );
    expect(await refusedWith(resign({}, Buffer.from("x").toString("base64")))).toContain(
      `${name}: bad signature`
    );
    expect(
      await refusedWith(resign({ segments: [{ ...seg1, seq: 0 }, seg2] }))
    ).toContain(`${name}: lists a segment number that is not one`);
    expect(
      await refusedWith(resign({ segments: [{ ...seg1, seq: 1.5 }, seg2] }))
    ).toContain(`${name}: lists a segment number that is not one`);
    expect(
      await refusedWith(resign({ head: { ...manifest.head, n: manifest.head.n + 1 } }))
    ).toContain(`${name}: ahead of the log this machine verified`);
    const key = name.slice("seg/".length, -"/manifest".length);
    expect(
      await refusedWith(resign({ segments: [{ ...seg1, eid: "0".repeat(32) }, seg2] }))
    ).toContain(
      `${name.replace("manifest", "00000001")}: names a team key the log does not`
    );

    await store.put(name, resign({ segments: [seg2] }));
    const gapped = await freshSync();
    expect(gapped.gaps).toEqual([`${key}: segment 1`]);
    expect(gapped.pulled).toBe(0);
  });

  test("a manifest signed on a fork of the log, at the same entry number", async () => {
    await setUp();
    const nora = await ctx("nora", writer);
    const forked = { ...nora.log, head: { ...nora.log.head, hash: "0".repeat(96) } };
    say(nora, "written on a forked log");
    await syncStreams({ ...nora, log: forked });

    const result = await syncStreams(await ctx("alex", owner));
    expect(result.pulled).toBe(0);
    expect(result.rejected.join()).toContain("signed on a fork of the log");
  });

  test("a signed manifest whose stream name climbs out, on S3; a folder store refuses the name", async () => {
    server.reset();
    store = s3Store(
      { bucket: "bucket", prefix: "pal", endpoint: server.endpoint },
      S3_KEYS
    );
    const log = await setUp();
    const plant = (stream: string, segments: unknown[]) => {
      const manifest = {
        v: 1,
        team: log.team,
        member: writer.member,
        stream,
        counter: 1,
        segments,
        head: log.head,
      };
      const text = JSON.stringify(manifest);
      const sig = sign(writer.signing.secretKey, "pal-team-manifest/v1", encode(text));
      const name = `seg/${writer.member}/${stream}/manifest`;
      server.objects.set(
        `pal/${name}`,
        encode(
          JSON.stringify({ manifest: text, sig: Buffer.from(sig).toString("base64") })
        )
      );

      return name;
    };
    const name = plant("../../../../../../escaped", []);
    plant("a".repeat(32), [{ seq: "../../../../../../../x", eid: "e", hash: "h" }]);

    const alex = await ctx("alex", owner);
    const result = await syncStreams(alex);
    expect(result.rejected.join()).toContain("not a stream id");
    expect(result.rejected.join()).toContain("a segment number that is not one");
    const sealedRoot = sealedCopy(alex.home, log.team, "");
    expect(existsSync(resolve(sealedRoot, ...name.split("/")))).toBe(false);

    const folder = directoryStore(resolve(dir, "folder-store"));
    await expect(folder.put(name, encode("x"))).rejects.toThrow("outside the store");
    expect(() => sealedCopy(alex.home, log.team, name)).toThrow(
      "outside the sealed copies"
    );
  });

  test("a removed writer's earlier events reach a fresh machine, and nothing they list after", async () => {
    const log = await setUp();
    const nora = await ctx("nora", writer);
    say(nora, "before my removal");
    await syncStreams(nora);
    const alex = await ctx("alex", owner);
    await syncStreams(alex);
    await appendEntry(store, log, owner, {
      kind: "remove",
      member: writer.member,
      streams: { [writer.member]: streamPins(alex.home, log.team, writer.member) },
    });
    say(nora, "after my removal");
    await syncStreams(nora);

    const fresh = await ctx("fresh", reader);
    const result = await syncStreams(fresh);
    expect(result.rejected).toEqual([]);
    expect(
      teamEvents(fresh.home, log.team)
        .filter((e) => e.member === writer.member)
        .map((e) => e.content?.text)
    ).toEqual(["before my removal"]);
  });

  test("a removed writer who rewrites what they wrote before is refused", async () => {
    const log = await setUp();
    const nora = await ctx("nora", writer);
    say(nora, "before my removal");
    await syncStreams(nora);
    const alex = await ctx("alex", owner);
    await syncStreams(alex);
    await appendEntry(store, log, owner, {
      kind: "remove",
      member: writer.member,
      streams: { [writer.member]: streamPins(alex.home, log.team, writer.member) },
    });
    const [name] = (await store.list(`seg/${writer.member}/`)).filter((n) =>
      n.endsWith("/manifest")
    );
    const signed = JSON.parse(
      new TextDecoder().decode((await store.get(name)) ?? encode(""))
    );
    const manifest = JSON.parse(signed.manifest);
    manifest.segments[0].hash = "0".repeat(96);
    const text = JSON.stringify(manifest);
    const sig = sign(writer.signing.secretKey, "pal-team-manifest/v1", encode(text));
    await store.put(
      name,
      encode(JSON.stringify({ manifest: text, sig: Buffer.from(sig).toString("base64") }))
    );

    const result = await syncStreams(await ctx("fresh", reader));
    expect(result.pulled).toBe(0);
    expect(result.rejected.join()).toContain("differs from what the team held");
  });

  test("a removed writer's new events", async () => {
    const log = await setUp();
    const nora = await ctx("nora", writer);
    await appendEntry(store, log, owner, { kind: "remove", member: writer.member });
    say(nora, "after my removal");
    await syncStreams(nora);

    const result = await syncStreams(await ctx("alex", owner));
    expect(result.pulled).toBe(0);
    expect(result.rejected.join()).toContain("not a writer");
  });
});

describe("team keys", () => {
  test("a wrap the operator planted, opening to another key, is refused", async () => {
    const log = await setUp();
    const epoch = log.state.epochs[0];
    const planted = crypto.getRandomValues(new Uint8Array(32));
    await wrapEpochKey(store, log, epoch.eid, planted, [memberRecord(writer)]);

    await expect(epochKey(store, log, writer, epoch)).rejects.toThrow(
      "does not match the log"
    );
    expect(await epochKey(store, log, owner, epoch)).toHaveLength(32);
  });
});

describe("deleted objects", () => {
  test("show as a gap, and any member who holds them puts them back", async () => {
    await setUp();
    const alex = await ctx("alex", owner);
    say(alex, "keep me");
    await syncStreams(alex);
    const nora = await ctx("nora", writer);
    await syncStreams(nora);

    const segment = readdirSync(resolve(storeDir, "seg", owner.member), {
      recursive: true,
    })
      .map(String)
      .find(isSegment) as string;
    removeOnceReleased(resolve(storeDir, "seg", owner.member, segment));
    const fresh = await ctx("fresh", writer);
    expect((await syncStreams(fresh)).gaps).toHaveLength(1);

    expect(await repairTeam(nora.home, nora.log.team, store)).toContain(
      `seg/${owner.member}/${segment.replaceAll("\\", "/")}`
    );
    expect((await syncStreams(fresh)).pulled).toBe(1);
  });
});
