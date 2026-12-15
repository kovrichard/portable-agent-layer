import { beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { storeLocation } from "../src/bronze/bronze";
import { preserveTranscripts } from "../src/bronze/transcript-preserve";
import { rawSizeFindings } from "../src/cli/doctor/storage";
import { agentDirOverrides, paths } from "../src/core/paths";
import { reload, write } from "../src/core/settings";
import { collectEvents } from "../src/tools/lib/collectors";
import { writeCursor } from "../src/tools/lib/collectors/cursors";
import {
  expiredRawCopies,
  pruneRawBySetting,
  pruneRawCopies,
} from "../src/tools/lib/collectors/raw-retention";
import { freshTestDir } from "./lib/test-home";

const NOW = Date.parse("2026-12-15T10:00:00.000Z");
const DAY = 24 * 60 * 60_000;
const TRANSCRIPT = `${'{"type":"user"}\n'.repeat(20)}`;

let home: string;
let archive: string;

function copy(key: string, ageDays: number, text = TRANSCRIPT): string {
  const path = resolve(archive, key);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, key.endsWith(".gz") ? Bun.gzipSync(text) : text);
  const at = new Date(NOW - ageDays * DAY);
  utimesSync(path, at, at);

  return path;
}

function readTo(key: string, claude: number, denials: number = claude): void {
  writeCursor("claude", { [key]: claude });
  writeCursor("claude-denials", { [key]: denials });
}

const manifestPath = () => resolve(paths.state(), "transcript-copies.json");

function writeManifest(entries: Record<string, string>): void {
  writeFileSync(manifestPath(), JSON.stringify(entries));
}

function pruneEvents(): Record<string, unknown>[] {
  const dir = resolve(home, "records", "bronze", "events");
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .flatMap((f) => readFileSync(resolve(dir, f), "utf-8").trim().split("\n"))
    .map((line) => JSON.parse(line))
    .filter((event) => event.type === "prune");
}

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  archive = storeLocation("transcripts", home);
  mkdirSync(archive, { recursive: true });
  write({});
  reload();
});

const KEY = "-work-repo/ses-1.jsonl";

describe("which transcript copies retention may delete", () => {
  test("an old copy both collectors read to the end", () => {
    copy(`${KEY}.gz`, 40);
    readTo(KEY, TRANSCRIPT.length);
    expect(expiredRawCopies(archive, 30, NOW).map((c) => c.key)).toEqual([KEY]);
  });

  test("not one a collector has not read to the end", () => {
    copy(`${KEY}.gz`, 40);
    readTo(KEY, TRANSCRIPT.length, TRANSCRIPT.length - 1);
    expect(expiredRawCopies(archive, 30, NOW)).toEqual([]);
  });

  test("the manifest's exact size, not the gzip trailer, decides what is fully read", () => {
    copy(`${KEY}.gz`, 40);
    readTo(KEY, TRANSCRIPT.length);
    writeManifest({ [KEY]: `${TRANSCRIPT.length + 10}:${NOW - 40 * DAY}` });
    expect(expiredRawCopies(archive, 30, NOW)).toEqual([]);
  });

  test("a copy's age is its session's, not when PAL copied it", () => {
    copy(`${KEY}.gz`, 1);
    readTo(KEY, TRANSCRIPT.length);
    writeManifest({ [KEY]: `${TRANSCRIPT.length}:${NOW - 40 * DAY}` });
    expect(expiredRawCopies(archive, 30, NOW).map((c) => c.key)).toEqual([KEY]);
  });

  test("not one younger than the window", () => {
    copy(`${KEY}.gz`, 20);
    readTo(KEY, TRANSCRIPT.length);
    expect(expiredRawCopies(archive, 30, NOW)).toEqual([]);
  });

  test("never a file no collector reads, nor a staged copy", () => {
    copy("-work-repo/ses-1/tool-results/out.txt", 40);
    copy(".staging/-work-repo/ses-2.jsonl.gz", 40);
    readTo("-work-repo/ses-2.jsonl", TRANSCRIPT.length);
    expect(expiredRawCopies(archive, 30, NOW)).toEqual([]);
  });
});

describe("pruning transcript copies", () => {
  test("with no retention.rawDays set, nothing is deleted", async () => {
    const path = copy(`${KEY}.gz`, 4000);
    readTo(KEY, TRANSCRIPT.length);
    await pruneRawBySetting();
    expect(existsSync(path)).toBe(true);
    expect(pruneEvents()).toEqual([]);
  });

  test("each deletion is an event, its key in the content store", async () => {
    const path = copy(`${KEY}.gz`, 40);
    readTo(KEY, TRANSCRIPT.length);
    const deleted = await pruneRawCopies(30, "command", archive, NOW);
    expect(deleted?.map((c) => c.key)).toEqual([KEY]);
    expect(existsSync(path)).toBe(false);
    const [event] = pruneEvents();
    expect(event).toMatchObject({
      store: "transcripts",
      outcome: "deleted",
      olderThanDays: 30,
      trigger: "command",
    });
    expect(JSON.stringify(event)).not.toContain("ses-1");
  });

  test("nothing is deleted while a copy is being written", async () => {
    const path = copy(`${KEY}.gz`, 40);
    readTo(KEY, TRANSCRIPT.length);
    writeFileSync(resolve(paths.state(), "transcript-preserve.lock"), "");
    expect(await pruneRawCopies(30, "command", archive, NOW)).toBeNull();
    expect(existsSync(path)).toBe(true);
  });

  test("a pruned copy is not copied again while its original is unchanged", async () => {
    const source = resolve(home, "projects");
    const original = resolve(source, KEY);
    mkdirSync(dirname(original), { recursive: true });
    writeFileSync(original, TRANSCRIPT);
    const old = new Date(Date.now() - 40 * DAY);
    utimesSync(original, old, old);
    const at = { source, target: archive, manifest: manifestPath() };
    await preserveTranscripts(at);
    readTo(KEY, TRANSCRIPT.length);
    expect(await pruneRawCopies(30, "command", archive)).toHaveLength(1);
    expect(await preserveTranscripts(at)).toMatchObject({ copied: 0, unchanged: 1 });
    expect(existsSync(resolve(archive, `${KEY}.gz`))).toBe(false);
  });

  test("a collect prunes by the setting once its collectors have run", async () => {
    for (const { env } of agentDirOverrides()) process.env[env] = resolve(home, env);
    process.env.XDG_DATA_HOME = resolve(home, "data");
    const path = copy(`${KEY}.gz`, 0);
    writeManifest({ [KEY]: `${TRANSCRIPT.length}:${Date.now() - 400 * DAY}` });
    readTo(KEY, TRANSCRIPT.length);
    write({ retention: { rawDays: 30 } });
    reload();
    await collectEvents();
    expect(existsSync(path)).toBe(false);
  });
});

describe("the doctor on transcript copy size", () => {
  test("notes a large archive while no window is set", () => {
    copy(`${KEY}.gz`, 1);
    expect(rawSizeFindings(home, 1).map((f) => f.id)).toEqual(["storage.raw"]);
  });

  test("is quiet once retention.rawDays is set", () => {
    copy(`${KEY}.gz`, 1);
    write({ retention: { rawDays: 90 } });
    reload();
    expect(rawSizeFindings(home, 1)).toEqual([]);
  });
});
