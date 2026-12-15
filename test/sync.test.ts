import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import * as fs from "node:fs";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { directoryStore } from "../src/sync/blob-store";
import { openBlob, randomKey, sealBlob } from "../src/sync/crypto";
import { fileKeys } from "../src/sync/keys";
import { readSyncState } from "../src/sync/state";
import { syncOnce } from "../src/sync/sync";
import { linkDir } from "./lib/links";
import { freshTestDir } from "./lib/test-home";

const EVENTS = "records/bronze/events/2026-10.jsonl";
const GOALS = "telos/GOALS.md";

let dir: string;
let storeRoot: string;
let account: Uint8Array<ArrayBuffer>;
const homes = { A: "", B: "" };

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  storeRoot = resolve(dir, "bucket");
  homes.A = resolve(dir, "a");
  homes.B = resolve(dir, "b");
  account = randomKey();
});

function put(machine: keyof typeof homes, path: string, text: string): void {
  const file = resolve(homes[machine], path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const read = (machine: keyof typeof homes, path: string) =>
  readFileSync(resolve(homes[machine], path), "utf-8");

const lineSet = (machine: keyof typeof homes, path: string) =>
  new Set(read(machine, path).split("\n").filter(Boolean));

function sync(machine: keyof typeof homes) {
  process.env.PAL_HOME = homes[machine];

  return syncOnce({
    store: directoryStore(storeRoot),
    account,
    home: homes[machine],
    machine: `m${machine}`,
  });
}

function blobFiles(root = storeRoot): string[] {
  if (!existsSync(root)) return [];

  return readdirSync(root).flatMap((entry) => {
    const path = resolve(root, entry);

    return statSync(path).isDirectory() ? blobFiles(path) : [path];
  });
}

async function converge() {
  await sync("A");
  await sync("B");
  await sync("A");
}

describe("two machines", () => {
  beforeEach(() => {
    put("A", EVENTS, '{"id":"a1","type":"turn"}\n');
    put("B", EVENTS, '{"id":"b1","type":"turn"}\n');
    put("A", GOALS, "Ship sync.\n");
  });

  test("end with the same lines in append-only files and the same whole files", async () => {
    await converge();

    expect(lineSet("A", EVENTS)).toEqual(lineSet("B", EVENTS));
    expect(lineSet("B", EVENTS).has('{"id":"a1","type":"turn"}')).toBe(true);
    expect(read("B", GOALS)).toBe("Ship sync.\n");
  });

  test("a first run counts one upload per file, not the line it logs about itself", async () => {
    expect((await sync("A")).pushed).toBe(2);
  });

  test("settle: another run on either machine uploads and changes nothing", async () => {
    await converge();
    await converge();
    const blobs = blobFiles().length;

    for (const machine of ["A", "B", "A"] as const)
      expect(await sync(machine)).toEqual({
        pushed: 0,
        pulled: 0,
        written: [],
        quarantined: [],
        refused: [],
      });
    expect(blobFiles().length).toBe(blobs);
  });

  test("a local line still waiting to upload when a pull reads the file is uploaded after", async () => {
    put("B", EVENTS, '{"id":"b1","type":"turn"}\n');
    await sync("B");
    put("A", EVENTS, '{"id":"a1","type":"turn"}\n');
    await sync("A");
    const readFile = fs.readFileSync;
    let waiting = true;
    const meanwhile = spyOn(fs, "readFileSync").mockImplementation(((
      file: fs.PathOrFileDescriptor,
      options?: { encoding?: null; flag?: string } | null
    ) => {
      if (waiting && file === resolve(homes.B, EVENTS)) {
        waiting = false;
        fs.appendFileSync(file as string, '{"id":"b2","type":"commit"}\n');
      }

      return readFile(file, options);
    }) as typeof fs.readFileSync);

    await sync("B");
    meanwhile.mockRestore();
    await sync("B");
    await sync("A");

    expect(lineSet("A", EVENTS)).toEqual(lineSet("B", EVENTS));
    expect(read("A", EVENTS)).toContain('"b2"');
  });

  test("a local line written while pulling neither tears an upload nor stays behind", async () => {
    put("B", EVENTS, '{"id":"b1","type":"turn"}\n');
    await sync("B");
    put("A", EVENTS, '{"id":"a1","type":"turn"}\n');
    await sync("A");
    const append = fs.appendFileSync;
    const meanwhile = spyOn(fs, "appendFileSync").mockImplementation((file, data) => {
      if (String(data).includes('"a1"')) append(file, '{"id":"b2","type":"commit"}\n');
      append(file, data);
    });

    await sync("B");
    meanwhile.mockRestore();
    await sync("B");
    await sync("A");

    const lines = read("A", EVENTS).split("\n").filter(Boolean);
    expect(lines.map((line) => JSON.parse(line).id).sort()).toEqual(["a1", "b1", "b2"]);
  });

  test("lines pulled from another machine are not uploaded back", async () => {
    await sync("A");
    await sync("B");
    const store = directoryStore(storeRoot);
    const { id, dataKey } = await fileKeys(store, account).forPath(EVENTS);
    const uploads = await store.list(`seg/mB/${id}/`);
    const uploaded = await Promise.all(
      uploads.map(async (name) => {
        const seq = Number(name.split("/").at(-1));
        const blob = (await store.get(name)) as Uint8Array<ArrayBuffer>;

        return new TextDecoder().decode(
          await openBlob(dataKey, blob, { fileId: id, machine: "mB", seq })
        );
      })
    );

    expect(uploaded.join("")).toBe('{"id":"b1","type":"turn"}\n');
    expect(readSyncState(homes.B).pushed[EVENTS].bytes).toBe(
      Buffer.byteLength(read("B", EVENTS))
    );
  });

  test("the store holds no plaintext: no line, no path, no file name", async () => {
    await converge();
    const everything = blobFiles()
      .map((file) => `${file.slice(storeRoot.length)}\n${readFileSync(file, "latin1")}`)
      .join("\n");

    for (const secret of ['"id":"a1"', "Ship sync", "GOALS", "telos", "bronze"])
      expect(everything.includes(secret)).toBe(false);
  });
});

describe("scope", () => {
  test("machine state, backups, raw transcripts and linked skills never leave", async () => {
    put("A", "memory/state/sessions.json", "{}");
    put("A", "telos/backups/GOALS.md", "old");
    put("A", "records/raw/claude/x.jsonl", "{}\n");
    put("A", "records/ledger/actions.jsonl", "{}\n");
    put("A", "skills/mine/SKILL.md", "mine");
    put("A", "shipped/SKILL.md", "shipped");
    linkDir(resolve(homes.A, "shipped"), resolve(homes.A, "skills/linked"));
    await converge();

    expect(read("B", "skills/mine/SKILL.md")).toBe("mine");

    for (const path of [
      "memory/state/sessions.json",
      "telos/backups/GOALS.md",
      "records/raw/claude/x.jsonl",
      "records/ledger/actions.jsonl",
      "skills/linked/SKILL.md",
    ])
      expect(existsSync(resolve(homes.B, path))).toBe(false);
  });
});

describe("whole files changed on both machines", () => {
  test("the later sync keeps its copy and quarantines the other; both then agree", async () => {
    put("A", GOALS, "v1\n");
    await converge();
    put("A", GOALS, "from A\n");
    await sync("A");
    put("B", GOALS, "from B\n");
    const result = await sync("B");
    await sync("A");

    expect(result.quarantined).toContain(GOALS);
    expect(read("B", GOALS)).toBe("from B\n");
    expect(read("A", GOALS)).toBe("from B\n");
    expect(
      readFileSync(resolve(homes.B, "backups/sync-quarantine", `${GOALS}.v2`), "utf-8")
    ).toBe("from A\n");
  });

  test("a machine joining with its own copy yields, and keeps it in quarantine", async () => {
    put("A", GOALS, "real goals\n");
    put("B", GOALS, "template\n");
    await sync("A");
    await sync("B");

    expect(read("B", GOALS)).toBe("real goals\n");
    expect(
      readFileSync(resolve(homes.B, "backups/sync-quarantine", `${GOALS}.local`), "utf-8")
    ).toBe("template\n");
  });
});

describe("the reaction samples stay on their machine", () => {
  const SAMPLES = "memory/adaptation/reaction-samples.json";

  test("each machine keeps its own, and neither travels", async () => {
    put("A", SAMPLES, '[{"text":"from A"}]');
    put("B", SAMPLES, '[{"text":"from B"}]');
    await converge();
    await sync("A");

    expect(read("A", SAMPLES)).toBe('[{"text":"from A"}]');
    expect(read("B", SAMPLES)).toBe('[{"text":"from B"}]');
  });

  test("a copy an older version uploaded is left unread, not refused, and skipped after", async () => {
    const store = directoryStore(storeRoot);
    const { id, dataKey } = await fileKeys(store, account).forPath(SAMPLES);
    const plain = new TextEncoder().encode('[{"text":"old upload"}]');
    await store.put(
      `whole/${id}/1`,
      await sealBlob(dataKey, plain, { fileId: id, machine: "whole", seq: 1 })
    );
    put("B", SAMPLES, '[{"text":"mine"}]');

    expect((await sync("B")).refused).toEqual([]);
    expect(read("B", SAMPLES)).toBe('[{"text":"mine"}]');
    expect(readSyncState(homes.B).whole[SAMPLES]).toEqual({ hash: "", version: 1 });
  });

  test("a log stored as a whole file is still refused as out of scope", async () => {
    const store = directoryStore(storeRoot);
    const { id, dataKey } = await fileKeys(store, account).forPath(EVENTS);
    const plain = new TextEncoder().encode('{"id":"x"}\n');
    await store.put(
      `whole/${id}/1`,
      await sealBlob(dataKey, plain, { fileId: id, machine: "whole", seq: 1 })
    );

    expect((await sync("B")).refused).toEqual([`${id}: out-of-scope`]);
  });
});

describe("an install that has not moved its state yet", () => {
  test("keeps the sync's own state in memory/state and never creates state/", async () => {
    put("A", "memory/state/sessions.json", "{}");
    put("A", GOALS, "Ship sync.\n");
    await sync("A");

    expect(existsSync(resolve(homes.A, "state"))).toBe(false);
    expect(existsSync(resolve(homes.A, "memory/state/sync/state.json"))).toBe(true);
  });
});

describe("a machine joining with its own actor", () => {
  const actor = (id: string) => `${JSON.stringify({ id, label: id, createdAt: "x" })}\n`;

  test("adopts the first machine's actor, and both know the old id as an alias", async () => {
    put("A", "memory/actor.json", actor("actor-a"));
    put("B", "memory/actor.json", actor("actor-b"));
    await sync("A");
    const join = await sync("B");
    await converge();

    expect(read("B", "memory/actor.json")).toBe(actor("actor-a"));
    expect(join.quarantined).not.toContain("memory/actor.json");

    for (const machine of ["A", "B"] as const)
      expect(read(machine, "memory/actors/actor-b.md")).toContain('aliasOf: "actor-a"');
  });
});

describe("a dishonest server", () => {
  beforeEach(() => {
    put("A", EVENTS, '{"id":"a1","type":"turn"}\n');
    put("A", GOALS, "Ship sync.\n");
  });

  test("a tampered segment is refused, and the rest still syncs", async () => {
    await sync("A");
    const segment = blobFiles().find((file) =>
      file.startsWith(resolve(storeRoot, "seg", "mA"))
    ) as string;
    const bytes = readFileSync(segment);
    bytes[bytes.length - 1] ^= 1;
    writeFileSync(segment, bytes);
    const result = await sync("B");

    expect(result.refused.some((line) => line.endsWith(": tampered"))).toBe(true);
    expect(read("B", GOALS)).toBe("Ship sync.\n");
  });

  test("an older manifest served again is a rollback", async () => {
    await sync("A");
    await sync("B");
    const manifest = resolve(storeRoot, "manifest", "mA");
    const old = readFileSync(manifest);
    put("A", EVENTS, '{"id":"a1","type":"turn"}\n{"id":"a2","type":"turn"}\n');
    await sync("A");
    await sync("B");
    writeFileSync(manifest, old);

    expect((await sync("B")).refused).toEqual(["mA: rollback"]);
  });
});
