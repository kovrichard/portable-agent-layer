import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { backupSizeFindings } from "../src/cli/doctor/storage";
import { reload, write } from "../src/core/settings";
import { autoBackup } from "../src/hooks/handlers/backup";
import { backupsBeyond, pruneBackups } from "../src/hooks/lib/backup-retention";
import { freshTestDir } from "./lib/test-home";

const WEEKLY = [
  "pal-backup-20261104102910.zip",
  "pal-backup-20261111120948.zip",
  "pal-backup-20261118123521.zip",
  "pal-backup-20261125123533.zip",
];
const MIGRATION = [
  "data-2026-11-26T10-09-43-929Z.tar",
  "data-2026-11-27T06-12-06-894Z.tar",
];
const NEVER_PRUNED = [
  "memory-backups-2026-11-20T09-19-49-187Z.manifest.jsonl",
  "v12-raw-to-records-2026-11-26T10-10-17-197Z.manifest.jsonl",
  "my-own-export.zip",
  "data-2026-11-26T10-09-43-929Z.tar.partial",
];
const NEVER_PRUNED_FOLDERS = [
  "sync-quarantine",
  "data-2026-11-27T06-12-06-894Z.verify",
  "v14-state-to-root-sweep-2026-11-27T08-56-46-880Z",
];

let home: string;
let backups: string;

function seedBackups(): void {
  for (const name of [...WEEKLY, ...MIGRATION, ...NEVER_PRUNED])
    writeFileSync(resolve(backups, name), "x".repeat(10));

  for (const name of NEVER_PRUNED_FOLDERS) mkdirSync(resolve(backups, name));
}

function pruneEvents(): Record<string, unknown>[] {
  const dir = resolve(home, "records", "bronze", "events");
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .flatMap((f) => readFileSync(resolve(dir, f), "utf-8").trim().split("\n"))
    .map((line) => JSON.parse(line))
    .filter((event) => event.type === "prune");
}

function keepBackups(keep: number | undefined): void {
  write(keep === undefined ? {} : { retention: { backups: keep } });
  reload();
}

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  backups = resolve(home, "backups");
  mkdirSync(backups, { recursive: true });
  seedBackups();
  keepBackups(undefined);
});

describe("pruning backups", () => {
  test("with no retention.backups set, the stop hook deletes nothing", async () => {
    await autoBackup();

    for (const name of [...WEEKLY, ...MIGRATION, ...NEVER_PRUNED])
      expect(existsSync(resolve(backups, name))).toBe(true);
    expect(pruneEvents()).toEqual([]);
  });

  test("the stop hook keeps the newest N of each kind apart", async () => {
    keepBackups(1);
    await autoBackup();
    const left = readdirSync(backups);
    expect(left).toContain(WEEKLY[3]);
    expect(left).toContain(MIGRATION[1]);

    for (const name of [...WEEKLY.slice(0, 3), MIGRATION[0]])
      expect(left).not.toContain(name);
  });

  test("manifests, foreign files and folders are never pruned", () => {
    pruneBackups(1, "command", backups);

    for (const name of [...NEVER_PRUNED, ...NEVER_PRUNED_FOLDERS])
      expect(existsSync(resolve(backups, name))).toBe(true);
  });

  test("each deletion is an event, its path in the content store", () => {
    const deleted = pruneBackups(3, "command", backups);
    expect(deleted.map((b) => b.name)).toEqual([WEEKLY[0]]);
    const [event] = pruneEvents();
    expect(event).toMatchObject({
      store: "backups",
      outcome: "deleted",
      bytes: 10,
      keep: 3,
      trigger: "command",
    });
    expect(JSON.stringify(event)).not.toContain(WEEKLY[0]);
  });

  test("keeping more than there are deletes nothing", () => {
    expect(backupsBeyond(10, backups)).toEqual([]);
  });
});

describe("the doctor on backup size", () => {
  test("warns past the limit while no retention is set", () => {
    expect(backupSizeFindings(home, 50).map((f) => f.id)).toEqual(["storage.backups"]);
  });

  test("is quiet below the limit", () => {
    expect(backupSizeFindings(home, 1000)).toEqual([]);
  });

  test("is quiet once the user set retention.backups", () => {
    keepBackups(4);
    expect(backupSizeFindings(home, 50)).toEqual([]);
  });
});
