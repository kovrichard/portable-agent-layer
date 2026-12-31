import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import {
  preserveTranscripts,
  preserveTranscriptsOnce,
  transcriptArchive,
  transcriptSources,
} from "../src/bronze/transcript-preserve";
import { removeOnceReleased } from "./lib/remove-once-released";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

let root: string;
let at: { source: string; target: string; manifest: string };

function writeTranscript(rel: string, body: string): string {
  const file = resolve(at.source, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, body);

  return file;
}

function copied(rel: string): string {
  return new TextDecoder().decode(
    Bun.gunzipSync(readFileSync(resolve(at.target, `${rel}.gz`)))
  );
}

beforeEach(() => {
  root = freshTestDir(import.meta.file);
  at = {
    source: resolve(root, "projects"),
    target: resolve(root, "content", "claude"),
    manifest: resolve(root, "state", "transcript-copies.json"),
  };
});

describe("preserveTranscripts", () => {
  test("gzips every transcript, subagents and sidecar files included", async () => {
    writeTranscript("-proj/s1.jsonl", '{"a":1}\n');
    writeTranscript("-proj/s1/subagents/agent-x.jsonl", '{"b":2}\n');
    writeTranscript("-proj/s1/tool-results/out.txt", "output");
    expect(await preserveTranscripts(at)).toEqual({ copied: 3, unchanged: 0, failed: 0 });
    expect(copied("-proj/s1.jsonl")).toBe('{"a":1}\n');
    expect(copied("-proj/s1/subagents/agent-x.jsonl")).toBe('{"b":2}\n');
    expect(copied("-proj/s1/tool-results/out.txt")).toBe("output");
  });

  test("a second run copies nothing that has not changed", async () => {
    writeTranscript("-proj/s1.jsonl", '{"a":1}\n');
    await preserveTranscripts(at);
    expect(await preserveTranscripts(at)).toEqual({ copied: 0, unchanged: 1, failed: 0 });
  });

  test("a transcript that grew is copied again, whole", async () => {
    const file = writeTranscript("-proj/s1.jsonl", '{"a":1}\n');
    await preserveTranscripts(at);
    writeFileSync(file, '{"a":1}\n{"a":2}\n');
    utimesSync(file, new Date(), new Date(Date.now() + 5000));
    expect((await preserveTranscripts(at)).copied).toBe(1);
    expect(copied("-proj/s1.jsonl")).toBe('{"a":1}\n{"a":2}\n');
  });

  test("the copy outlives the original", async () => {
    const file = writeTranscript("-proj/s1.jsonl", '{"a":1}\n');
    await preserveTranscripts(at);
    removeOnceReleased(file);
    expect(existsSync(file)).toBe(false);
    expect(copied("-proj/s1.jsonl")).toBe('{"a":1}\n');
  });

  test("no source folder copies nothing and does not throw", async () => {
    expect(await preserveTranscripts(at)).toEqual({ copied: 0, unchanged: 0, failed: 0 });
  });
});

describe("PreserveTranscripts entrypoint", () => {
  test("copies the configured Claude dir into the PAL home's content store", async () => {
    const claudeDir = resolve(root, "claude");
    const home = resolve(root, "home");
    mkdirSync(resolve(claudeDir, "projects", "-proj"), { recursive: true });
    writeFileSync(resolve(claudeDir, "projects", "-proj", "s1.jsonl"), "{}\n");
    const run = Bun.spawnSync(
      ["bun", resolve(import.meta.dir, "../src/hooks/PreserveTranscripts.ts")],
      { env: { ...process.env, PAL_HOME: home, PAL_CLAUDE_DIR: claudeDir } }
    );
    expect(run.exitCode).toBe(0);
    expect(
      existsSync(resolve(home, "records", "raw", "claude", "-proj", "s1.jsonl.gz"))
    ).toBe(true);
  });
});

describe("Cursor transcripts", () => {
  function cursorProject(): string {
    process.env.PAL_HOME = resolve(root, "home");
    process.env.PAL_CURSOR_DIR = resolve(root, "cursor");

    return resolve(root, "cursor", "projects", "-work-app");
  }

  function writeIn(dir: string, rel: string, body: string): void {
    mkdirSync(resolve(dir, rel, ".."), { recursive: true });
    writeFileSync(resolve(dir, rel), body);
  }

  const rawCursor = () => resolve(root, "home", "records", "raw", "cursor", "-work-app");

  test("are copied into raw, and Cursor's other project files are not", async () => {
    const project = cursorProject();
    writeIn(project, "agent-transcripts/c1/c1.jsonl", '{"c":1}\n');
    writeIn(project, "mcp-auth.json", '{"token":"secret"}');
    writeIn(project, "worker.log", "log");

    expect(await preserveTranscriptsOnce(transcriptSources(["cursor"]))).toEqual({
      copied: 1,
      unchanged: 0,
      failed: 0,
    });
    const copy = resolve(rawCursor(), "agent-transcripts", "c1", "c1.jsonl.gz");
    expect(new TextDecoder().decode(Bun.gunzipSync(readFileSync(copy)))).toBe(
      '{"c":1}\n'
    );
    expect(readdirSync(rawCursor())).toEqual(["agent-transcripts"]);
  });

  test("a later turn copies only what changed", async () => {
    const project = cursorProject();
    writeIn(project, "agent-transcripts/c1/c1.jsonl", '{"c":1}\n');
    await preserveTranscriptsOnce(transcriptSources(["cursor"]));
    writeIn(project, "agent-transcripts/c2/c2.jsonl", '{"c":2}\n');

    expect(await preserveTranscriptsOnce(transcriptSources(["cursor"]))).toEqual({
      copied: 1,
      unchanged: 1,
      failed: 0,
    });
  });

  test("a sweep for Claude alone leaves them for the next Cursor turn", async () => {
    writeIn(cursorProject(), "agent-transcripts/c1/c1.jsonl", '{"c":1}\n');
    process.env.PAL_CLAUDE_DIR = resolve(root, "claude");

    expect(await preserveTranscriptsOnce(transcriptSources(["claude"]))).toEqual({
      copied: 0,
      unchanged: 0,
      failed: 0,
    });
  });

  test("the entrypoint copies the agents it is given", () => {
    writeIn(cursorProject(), "agent-transcripts/c1/c1.jsonl", '{"c":1}\n');
    const run = Bun.spawnSync(
      ["bun", resolve(import.meta.dir, "../src/hooks/PreserveTranscripts.ts"), "cursor"],
      { env: { ...process.env } }
    );

    expect(run.exitCode).toBe(0);
    expect(
      existsSync(resolve(rawCursor(), "agent-transcripts", "c1", "c1.jsonl.gz"))
    ).toBe(true);
  });
});

describe("transcriptArchive", () => {
  test("is the Claude folder of the PAL home's content store, where usage reads deleted transcripts", async () => {
    process.env.PAL_HOME = root;
    expect(transcriptArchive()).toBe(resolve(root, "records", "raw", "claude"));
  });
});

describe("preserveTranscriptsOnce", () => {
  const lockIn = (home: string) =>
    resolve(home, "memory", "state", "transcript-preserve.lock");

  test("a live lock means another copy is running, so this one skips", async () => {
    process.env.PAL_HOME = root;
    mkdirSync(resolve(lockIn(root), ".."), { recursive: true });
    writeFileSync(lockIn(root), "");
    expect(await preserveTranscriptsOnce([at])).toBeNull();
  });

  test("a stale lock is taken over and released afterwards", async () => {
    process.env.PAL_HOME = root;
    mkdirSync(resolve(lockIn(root), ".."), { recursive: true });
    writeFileSync(lockIn(root), "");
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    utimesSync(lockIn(root), hourAgo, hourAgo);
    writeTranscript("-proj/s1.jsonl", "{}\n");
    expect((await preserveTranscriptsOnce([at]))?.copied).toBe(1);
    expect(existsSync(lockIn(root))).toBe(false);
  });
});
