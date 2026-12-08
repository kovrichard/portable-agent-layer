import { beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { type BlobStore, directoryStore } from "../src/sync/blob-store";
import type { Identity } from "../src/team/identity";
import {
  appendEntry,
  createTeam,
  entryHash,
  LogError,
  logName,
  memberRecord,
  readLog,
  type TeamLog,
} from "../src/team/log";
import { type EntryBody, LogRuleError } from "../src/team/log-rules";
import { sign } from "../src/team/pq";
import { testIdentities } from "./lib/team";
import { freshTestDir } from "./lib/test-home";

let dir: string;
let store: BlobStore;
let owner: Identity;
let admin: Identity;
let writer: Identity;
let outsider: Identity;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  store = directoryStore(resolve(dir, "team"));
  [owner, admin, writer, outsider] = testIdentities(4);
});

async function teamWithAdmin(): Promise<TeamLog> {
  const team = await createTeam(store, "acmecorp", owner);
  const log = await readLog(store, team);

  return appendEntry(store, log, owner, {
    kind: "add",
    member: memberRecord(admin),
    role: "admin",
  });
}

/** Writes the next entry signed by its author with no rule check, as a rogue client would. */
async function forgeEntry(log: TeamLog, author: Identity, body: EntryBody) {
  const entry = {
    v: 1,
    n: log.head.n + 1,
    prev: log.head.hash,
    ts: new Date().toISOString(),
    author: author.member,
    body,
  };
  const text = JSON.stringify(entry);
  const sig = sign(
    author.signing.secretKey,
    "pal-team-log/v1",
    new TextEncoder().encode(text)
  );
  const stored = JSON.stringify({
    entry: text,
    sig: Buffer.from(sig).toString("base64"),
  });
  await store.put(logName(entry.n), new TextEncoder().encode(stored));
}

const add = (who: Identity, role: string) =>
  ({ kind: "add", member: memberRecord(who), role }) as const;

describe("who may change the team", () => {
  test("an owner adds an admin, and an admin adds a writer", async () => {
    const log = await appendEntry(
      store,
      await teamWithAdmin(),
      admin,
      add(writer, "writer")
    );

    expect(log.head.n).toBe(2);
    expect([...log.state.members.values()].map((m) => m.role)).toEqual([
      "owner",
      "admin",
      "writer",
    ]);
  });

  test("an admin may not hand out admin, a writer may not add anyone, an outsider may not act", async () => {
    const log = await teamWithAdmin();
    const withWriter = await appendEntry(store, log, admin, add(writer, "writer"));

    await expect(
      appendEntry(store, withWriter, admin, add(outsider, "admin"))
    ).rejects.toThrow("only an owner may give or take a privileged role");
    await expect(
      appendEntry(store, withWriter, writer, add(outsider, "reader"))
    ).rejects.toThrow(LogRuleError);
    await expect(
      appendEntry(store, withWriter, outsider, add(outsider, "reader"))
    ).rejects.toThrow("is not a member");
    await expect(
      appendEntry(store, withWriter, admin, { kind: "remove", member: owner.member })
    ).rejects.toThrow("privileged");
  });

  test("the last owner cannot leave or be demoted, and the owner role cannot be redefined", async () => {
    const log = await teamWithAdmin();

    await expect(
      appendEntry(store, log, owner, { kind: "remove", member: owner.member })
    ).rejects.toThrow("at least one owner");
    await expect(
      appendEntry(store, log, owner, {
        kind: "role",
        member: owner.member,
        role: "admin",
      })
    ).rejects.toThrow("at least one owner");
    await expect(
      appendEntry(store, log, owner, {
        kind: "define-role",
        role: "owner",
        permissions: ["read"],
      })
    ).rejects.toThrow("cannot be redefined");
  });

  test("an owner defines a custom role and assigns it", async () => {
    let log = await teamWithAdmin();
    log = await appendEntry(store, log, owner, {
      kind: "define-role",
      role: "contractor",
      permissions: ["read", "write"],
    });
    log = await appendEntry(store, log, admin, add(writer, "contractor"));

    expect(log.state.roles.get("contractor")).toEqual(["read", "write"]);
    expect(log.state.members.get(writer.member)?.role).toBe("contractor");
  });
});

describe("what a broken log says", () => {
  const unsigned = (entry: Record<string, unknown>) =>
    new TextEncoder().encode(JSON.stringify({ entry: JSON.stringify(entry), sig: "" }));

  test("an empty store, another team's, or a second team in one store", async () => {
    await expect(readLog(store, "0".repeat(32))).rejects.toThrow(
      "team log wrong-team: the store holds no team"
    );
    const log = await teamWithAdmin();
    await expect(readLog(store, "0".repeat(32))).rejects.toThrow(
      `team log wrong-team: this store's team is ${log.team}`
    );
    await expect(createTeam(store, "again", owner)).rejects.toThrow(
      "team log wrong-team: this store already holds a team"
    );
  });

  test("an entry that is no entry, a gap, or one that does not follow the last", async () => {
    const log = await appendEntry(
      store,
      await teamWithAdmin(),
      admin,
      add(writer, "writer")
    );
    const second = (await store.get(logName(2))) as Uint8Array;
    const entry = JSON.parse(JSON.parse(new TextDecoder().decode(second)).entry);

    await store.put(logName(1), new TextEncoder().encode("{not json"));
    await expect(readLog(store, log.team)).rejects.toThrow(
      "team log tampered: entry 1 is not a log entry"
    );

    const gap = directoryStore(resolve(dir, "gap"));
    await gap.put(logName(0), (await store.get(logName(0))) as Uint8Array);
    await gap.put(logName(2), second);
    await expect(readLog(gap, log.team)).rejects.toThrow(
      "team log tampered: entry 1 is missing"
    );

    for (const broken of [{ v: 2 }, { n: 3 }, { prev: "0".repeat(96) }]) {
      await gap.put(logName(1), unsigned({ ...entry, n: 1, ...broken }));
      await gap.put(logName(2), second);
      await expect(readLog(gap, log.team)).rejects.toThrow(
        "team log tampered: entry 1 does not follow entry 0"
      );
    }
  });

  test("a rollback and a fork name the entry they stop at", async () => {
    const log = await teamWithAdmin();
    const longer = await appendEntry(store, log, admin, add(writer, "writer"));

    const rolledBack = directoryStore(resolve(dir, "rolled-back"));
    await rolledBack.put(logName(0), (await store.get(logName(0))) as Uint8Array);
    await expect(readLog(rolledBack, log.team, longer.head)).rejects.toThrow(
      "team log rollback: the log ends before entry 2"
    );
    const forkLog = await readLog(rolledBack, log.team);
    await appendEntry(rolledBack, forkLog, owner, add(outsider, "admin"));
    await expect(readLog(rolledBack, log.team, log.head)).rejects.toThrow(
      "team log fork: entry 1 is not the one seen before"
    );
  });
});

describe("what a reader refuses", () => {
  test("a store holding another team", async () => {
    await teamWithAdmin();

    await expect(readLog(store, "0".repeat(32))).rejects.toThrow("wrong-team");
  });

  test("an edited, missing or re-signed entry", async () => {
    const log = await appendEntry(
      store,
      await teamWithAdmin(),
      admin,
      add(writer, "writer")
    );
    const original = (await store.get(logName(1))) as Uint8Array;
    const edited = new TextDecoder()
      .decode(original)
      .replace('\\"admin\\"', '\\"owner\\"');
    expect(edited).not.toBe(new TextDecoder().decode(original));

    await store.put(logName(1), new TextEncoder().encode(edited));
    await expect(readLog(store, log.team)).rejects.toThrow(LogError);

    await store.put(logName(1), original);
    expect((await readLog(store, log.team)).head).toEqual(log.head);

    const last = new TextDecoder().decode((await store.get(logName(2))) as Uint8Array);
    const restamped = last.replace(
      /\\"ts\\":\\"[^\\]+\\"/,
      '\\"ts\\":\\"2020-01-01T00:00:00.000Z\\"'
    );
    expect(restamped).not.toBe(last);
    await store.put(logName(2), new TextEncoder().encode(restamped));
    await expect(readLog(store, log.team)).rejects.toThrow("bad-signature");
  });

  test("a read from a pinned head checks the signatures after it, not the ones the chain already binds", async () => {
    const log = await teamWithAdmin();
    const stored = JSON.parse(
      new TextDecoder().decode((await store.get(logName(1))) ?? new Uint8Array())
    );
    const badSig = new TextEncoder().encode(
      JSON.stringify({
        ...stored,
        sig: Buffer.from("not a signature").toString("base64"),
      })
    );
    await store.put(logName(1), badSig);
    const head = {
      n: 1,
      hash: new Bun.CryptoHasher("sha384").update(badSig).digest("hex"),
    };

    await expect(readLog(store, log.team)).rejects.toThrow("bad-signature: entry 1");
    const genesis = { n: 0, hash: entryHash(log, 0) as string };
    await expect(readLog(store, log.team, genesis)).rejects.toThrow(
      "bad-signature: entry 1"
    );
    expect((await readLog(store, log.team, head)).head).toEqual(head);
  });

  test("a log cut back below the head it saw, or a different entry at that head", async () => {
    const log = await teamWithAdmin();
    const pinned = log.head;
    const longer = await appendEntry(store, log, admin, add(writer, "writer"));

    const rolledBack = directoryStore(resolve(dir, "rolled-back"));
    await rolledBack.put(logName(0), (await store.get(logName(0))) as Uint8Array);
    await expect(readLog(rolledBack, log.team, longer.head)).rejects.toThrow("rollback");

    const forked = directoryStore(resolve(dir, "forked"));
    await forked.put(logName(0), (await store.get(logName(0))) as Uint8Array);
    const forkLog = await readLog(forked, log.team);
    await appendEntry(forked, forkLog, owner, add(outsider, "admin"));
    await expect(readLog(forked, log.team, pinned)).rejects.toThrow("fork");
  });

  test("a signed epoch whose id is not 32 hex digits", async () => {
    const log = await teamWithAdmin();
    await forgeEntry(log, owner, {
      kind: "epoch",
      eid: "../../x",
      commit: "0".repeat(96),
    });
    await expect(readLog(store, log.team)).rejects.toThrow("tampered");

    await forgeEntry(log, owner, {
      kind: "epoch",
      eid: "a".repeat(32),
      commit: "0".repeat(96),
    });
    expect((await readLog(store, log.team)).state.epochs).toHaveLength(1);
  });

  test("a genesis whose owner id is not the hash of the owner's signing key", async () => {
    const genesis = {
      v: 1,
      n: 0,
      prev: null,
      ts: new Date().toISOString(),
      author: outsider.member,
      body: {
        kind: "genesis",
        name: "acmecorp",
        owner: { ...memberRecord(owner), member: outsider.member },
      },
    };
    const text = JSON.stringify(genesis);
    const sig = sign(
      owner.signing.secretKey,
      "pal-team-log/v1",
      new TextEncoder().encode(text)
    );
    const bytes = new TextEncoder().encode(
      JSON.stringify({ entry: text, sig: Buffer.from(sig).toString("base64") })
    );
    await store.put(logName(0), bytes);
    const team = new Bun.CryptoHasher("sha384").update(bytes).digest("hex").slice(0, 32);

    await expect(readLog(store, team)).rejects.toThrow("tampered");
  });

  test("a signed add whose member id is not bound to its key, or whose keys have the wrong shape", async () => {
    const log = await teamWithAdmin();
    const real = memberRecord(writer);
    const short = Buffer.from(writer.signing.publicKey.slice(1)).toString("base64");
    const wrongVersion = Buffer.from([2, ...writer.signing.publicKey.slice(1)]).toString(
      "base64"
    );
    const forgeries = [
      { ...real, member: outsider.member },
      { ...real, signingPublicKey: short },
      { ...real, signingPublicKey: wrongVersion },
      { ...real, kemPublicKey: Buffer.from("x".repeat(100)).toString("base64") },
    ];

    for (const member of forgeries) {
      await forgeEntry(log, owner, { kind: "add", member, role: "writer" });
      await expect(readLog(store, log.team)).rejects.toThrow("tampered");
    }

    await forgeEntry(log, owner, { kind: "add", member: real, role: "writer" });
    expect((await readLog(store, log.team)).state.members.has(writer.member)).toBe(true);
  });

  test("an entry by a member who was removed before it", async () => {
    let log = await teamWithAdmin();
    const beforeRemoval = log;
    log = await appendEntry(store, log, owner, { kind: "remove", member: admin.member });
    const replayed = directoryStore(resolve(dir, "backdated"));

    for (const n of [0, 1, 2])
      await replayed.put(logName(n), (await store.get(logName(n))) as Uint8Array);

    await expect(
      appendEntry(replayed, log, admin, add(outsider, "writer"))
    ).rejects.toThrow("is not a member");
    expect(beforeRemoval.state.members.has(admin.member)).toBe(true);
  });
});

describe("racing admins", () => {
  test("both entries land, one after the other", async () => {
    const log = await teamWithAdmin();
    const [a, b] = await Promise.all([
      appendEntry(store, log, owner, add(writer, "writer")),
      appendEntry(store, log, admin, add(outsider, "reader")),
    ]);
    const final = await readLog(store, log.team);

    expect(Math.max(a.head.n, b.head.n)).toBe(3);
    expect(final.state.members.size).toBe(4);
  });
});
