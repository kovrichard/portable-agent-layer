import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { allEventsSince } from "../src/bronze/events";
import { contentFor } from "../src/bronze/evidence";
import { logRound } from "../src/cli/minimum-round";
import type { InferenceOptions, InferenceResult } from "../src/inference/inference-types";
import { scopeOf } from "../src/progress/progress-tree";
import { copyForReader } from "../src/safety/reader-copy";
import { clearRun, newRun, type Run, readRun, writeRun } from "../src/safety/run-mode";
import { prependPath, writeFakeBin } from "./fixtures/fake-bin";
import { linkFile } from "./lib/links";
import { removeOnceReleased } from "./lib/remove-once-released";
import { outsideRepoHome } from "./lib/test-home";

const MINUTE = 60_000;
let repo: string;
let printed: string[];
let seen: { opts: InferenceOptions; files: string[] }[];

const git = (...args: string[]) => spawnSync("git", ["-C", repo, ...args]);

function write(path: string, text = "x"): void {
  mkdirSync(dirname(resolve(repo, path)), { recursive: true });
  writeFileSync(resolve(repo, path), text);
}

let homes = 0;

function folder(name: string): string {
  const path = resolve(outsideRepoHome(import.meta.file), String(homes), name);
  mkdirSync(path, { recursive: true });

  return realpathSync(path);
}

beforeEach(() => {
  mock.restore();
  homes++;
  process.env.PAL_HOME = folder("pal");
  repo = folder("repo");
  spyOn(process, "cwd").mockReturnValue(repo);
  printed = [];
  seen = [];
  spyOn(console, "log").mockImplementation((...args) => printed.push(args.join(" ")));
});

function initRepo(): void {
  git("init", "-q");
  git("config", "user.name", "t");
  git("config", "user.email", "t@example.invalid");
  write(".gitignore", "ignored.txt\n");
  write("old.ts");
  git("add", "-A");
  const day = "2026-01-01T00:00:00Z";
  spawnSync("git", ["-C", repo, "commit", "-qm", "old"], {
    env: { ...process.env, GIT_COMMITTER_DATE: day, GIT_AUTHOR_DATE: day },
  });
}

function start(extra: Partial<Run> = {}): void {
  const now = Date.now();
  writeRun({
    ...newRun({
      kind: "minimum",
      scope: scopeOf(repo),
      now: new Date(now - 10 * MINUTE),
      until: new Date(now - MINUTE),
      latestEnd: new Date(now + 9 * MINUTE),
      goal: "a sharp brief",
      bar: ["clarity: 9/10, reread", "proof: 8/10, sources"],
    }),
    ...extra,
  });
}

const stored = () => readRun(scopeOf(repo));

const lastEvent = () =>
  allEventsSince(new Date(Date.now() - MINUTE)).findLast((e) => e.type === "minimum_run");

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(dir, resolve(entry.parentPath, entry.name)).split(sep).join("/")
    )
    .sort();
}

function answering(result: InferenceResult, meanwhile: () => void = () => {}) {
  return async (opts: InferenceOptions): Promise<InferenceResult> => {
    seen.push({ opts, files: filesUnder(opts.readDir ?? "") });
    meanwhile();

    return result;
  };
}

const scoring = (clarity: number, proof: number) =>
  answering({
    success: true,
    output: JSON.stringify({
      scores: [
        { dimension: "Proof ", score: proof, reason: "two sources" },
        { dimension: "clarity", score: clarity, reason: "the intro rambles." },
      ],
      worst: "no conclusion.\n",
    }),
  });

const round = (scores: string, infer = scoring(9, 8), work?: string[]) =>
  logRound({ scores, weakest: "w", did: "d", work }, infer);
const REACHED = "clarity: 9/10, proof: 8/10";

describe("a round past the floor that says every target is reached", () => {
  test("is scored by a fresh reader, whose scores count and are printed with its findings", async () => {
    initRepo();
    start();
    expect(await round(REACHED, scoring(6, 8))).toBe(0);
    const findings =
      "clarity 6/10, the intro rambles; proof 8/10, two sources; worst problem: no conclusion";
    expect(stored()).toMatchObject({
      readerChecks: 1,
      rounds: [
        { scores: REACHED, reader: { scores: "clarity: 6/10, proof: 8/10", findings } },
      ],
    });
    expect(printed).toEqual([
      "Round 1 logged.",
      "A fresh reader scores the work now (check 1/2).",
      `The fresh reader found: ${findings}. Its scores decide, and clarity is at 6/10 (target 9/10). Fix what it found, check it, and log the next round.`,
    ]);
    expect(lastEvent()).toMatchObject({ change: "read", missed: 1 });
    expect(contentFor(lastEvent()?.id as string)).toMatchObject({
      own: REACHED,
      findings,
    });
  });

  test("is checked twice at most, and every round keeps its own scores", async () => {
    initRepo();
    start();

    for (const clarity of [6, 7, 9]) await round(REACHED, scoring(clarity, 8));

    expect(seen).toHaveLength(2);
    expect(stored()?.readerChecks).toBe(2);
    expect(stored()?.rounds?.map((r) => r.reader?.scores)).toEqual([
      "clarity: 6/10, proof: 8/10",
      "clarity: 7/10, proof: 8/10",
      undefined,
    ]);
    expect(printed.at(-1)).toBe("Round 3 logged.");
  });

  test("may end the run when the reader agrees", async () => {
    initRepo();
    start();
    const handlers = process.listenerCount("SIGTERM");
    await round(REACHED);
    expect(process.listenerCount("SIGTERM")).toBe(handlers);
    expect(printed.at(-1)).toEndWith(
      "Its scores reach every target: the run may end. Summarise for the user, with its scores next to your own."
    );
  });

  test("gives the reader the goal, the bar and the changed files, never the agent's scores", async () => {
    initRepo();
    start({ rounds: [{ at: "", scores: "s", weakest: "my doubt", did: "my story" }] });
    write("new.ts");
    await round(REACHED);
    const [{ opts }] = seen;
    expect(opts).toMatchObject({ tier: "large", caller: "minimum-reader" });
    expect(opts.user).toContain("Goal: a sharp brief");
    expect(opts.user).toContain("- clarity: 9/10, reread");
    expect(opts.user).toContain("exactly these names: clarity | proof.");
    expect(opts.user).toContain("- new.ts");
    expect(opts.user).not.toContain("- old.ts");
    expect(opts.user + opts.system).not.toMatch(/my doubt|my story/);
  });

  test("shows it a copy without ignored files, credentials and links", async () => {
    initRepo();
    start();
    write("new.ts");
    write("ignored.txt");
    write(".env");
    write("keys/server.pem");
    write("fits.bin", "x".repeat(5_000_000));
    write("big.bin", "x".repeat(5_000_001));
    linkFile(resolve(repo, ".env"), resolve(repo, "link.txt"));
    await round(REACHED);
    expect(seen[0].files).toEqual([".gitignore", "fits.bin", "new.ts", "old.ts"]);
    expect(() => readdirSync(seen[0].opts.readDir ?? "")).toThrow();
    expect(readFileSync(resolve(repo, "new.ts"), "utf-8")).toBe("x");
  });

  test("can name a file git ignores", async () => {
    initRepo();
    start();
    write("ignored.txt");
    await round(REACHED, scoring(9, 8), ["ignored.txt"]);
    expect(seen[0].files).toContain("named/1-ignored.txt");
    expect(seen[0].opts.user).toContain("- named/1-ignored.txt");
  });

  test("is refused before it is logged when it names what the reader cannot get", async () => {
    initRepo();
    start();
    write("ignored.txt");
    write(".env");
    await expect(
      round(REACHED, scoring(9, 8), ["ignored.txt", ".env", "missing.md"])
    ).rejects.toThrow("the fresh reader cannot get .env, missing.md");
    expect(stored()?.rounds).toEqual([]);
  });

  const START = "the place to start:\n";

  function commit(path: string): void {
    write(path);
    git("add", "-A");
    git("commit", "-qm", path);
  }

  test("lists what the run committed, edited and added, and not what it deleted", async () => {
    initRepo();
    start();
    commit("a.ts");
    commit("b.ts");
    commit("gone.ts");
    removeOnceReleased(resolve(repo, "gone.ts"));
    write("old.ts", "edited");
    write("new.ts");
    await round(REACHED);
    expect(seen[0].opts.user).toContain(
      `${START}- b.ts\n- a.ts\n- old.ts\n- new.ts\nScore`
    );
  });

  test("lists at most 100 files, and says so when it knows of none", async () => {
    initRepo();
    start();
    await round(REACHED);
    expect(seen[0].opts.user).toContain(
      `${START}- none listed; look for what the goal describes\nScore`
    );

    for (let i = 0; i < 101; i++) write(`many/${i}.ts`);

    start();
    await round(REACHED);
    expect(seen[1].opts.user.match(/^- many/gm)).toHaveLength(100);
  });

  test("copies what the run changed first when not everything fits", () => {
    initRepo();
    write("old.ts", "12345");
    git("commit", "-qam", "x");
    write("new.ts", "12345");
    const target = folder("copy");
    const afterTheCommits = new Date(Date.now() + 60 * MINUTE).toISOString();
    const within = (bytes: number) =>
      copyForReader(repo, target, afterTheCommits, [], bytes);
    expect(within(9)).toEqual({ files: 1, changed: ["new.ts"] });
    expect(within(10).files).toBe(2);
    expect(within(21).files).toBe(2);
    expect(within(22).files).toBe(3);
  });

  test("keeps the scores when another round is logged while it is read", async () => {
    initRepo();
    start();
    const later = { at: "later", scores: "s", weakest: "w", did: "d" };
    const addRound = () => {
      const run = stored();
      if (run) writeRun({ ...run, rounds: [...(run.rounds ?? []), later] });
    };
    const reply = await scoring(6, 8)({ user: "", readDir: repo });
    await round(REACHED, answering(reply, addRound));
    expect(stored()?.rounds?.[0].reader?.scores).toBe("clarity: 6/10, proof: 8/10");
    expect(stored()?.rounds?.[1]).toEqual(later);
  });
});

describe("a round that needs no reader", () => {
  test.each([
    ["a target is missed", "clarity: 8/10, proof: 8/10", {}],
    ["both checks are used", REACHED, { readerChecks: 2 }],
    ["no reader works here", REACHED, { readerOff: "no route" }],
    ["the run ends at its floor", REACHED, { latestEnd: undefined }],
    [
      "the floor is ahead",
      REACHED,
      { until: new Date(Date.now() + MINUTE).toISOString() },
    ],
  ])("is only logged when %s", async (_, scores, extra) => {
    initRepo();
    start(extra);
    expect(await round(scores)).toBe(0);
    expect(seen).toEqual([]);
    expect(printed).toEqual(["Round 1 logged."]);
    expect(contentFor(lastEvent()?.id as string)).toMatchObject({ scores, did: "d" });
  });
});

describe("when the reader cannot score", () => {
  test.each([
    ["the call fails", answering({ success: false, error: "no route" }), "no route"],
    ["gives no reason", answering({ success: false }), "it gave no answer"],
    [
      "the call breaks",
      answering({ success: true }, () => {
        throw new Error("broken");
      }),
      "broken",
    ],
    [
      "it leaves a dimension out",
      answering({ success: true, output: '{"scores":[],"worst":"w"}' }),
      "it gave no score for clarity, proof",
    ],
  ])("and %s, the run says so and goes by its own scores", async (_, infer, reason) => {
    initRepo();
    start();
    expect(await round(REACHED, infer)).toBe(0);
    expect(stored()).toMatchObject({ readerOff: reason });
    expect(stored()?.rounds?.[0].reader).toBeUndefined();
    expect(printed.at(-1)).toBe(
      `No fresh reader could score the work: ${reason}. Your own scores decide; say so in the summary.`
    );
    expect(lastEvent()).toMatchObject({ change: "unread" });
    expect(contentFor(lastEvent()?.id as string)).toMatchObject({ reason });
  });

  test("because the repository holds nothing it may read, no model is asked", async () => {
    git("init", "-q");
    write(".env");
    start();
    await round(REACHED);
    expect(seen).toEqual([]);
    expect(stored()?.readerOff).toBe("there was no file it could read");
  });

  test("a run the user ended meanwhile stays ended", async () => {
    initRepo();
    start();
    const infer = answering({ success: false }, () => clearRun(scopeOf(repo)));
    await round(REACHED, infer);
    expect(stored()).toBeNull();
    expect(printed.at(-1)).toBe("The run ended while it was reading.");
  });

  test("a run started meanwhile does not get the scores of the one before", async () => {
    initRepo();
    start();
    const startAnother = () => start({ startedAt: new Date().toISOString() });
    const reply = await scoring(6, 8)({ user: "", readDir: repo });
    await round(REACHED, answering(reply, startAnother));
    expect(stored()?.readerChecks).toBeUndefined();
    expect(stored()?.rounds).toEqual([]);
    expect(printed.at(-1)).toBe("The run ended while it was reading.");
  });

  test("outside git the result must be named, and then it is read", async () => {
    start();
    write("brief.md");
    await expect(round(REACHED)).rejects.toThrow('name the result with --work "<file>"');
    expect(stored()?.rounds).toEqual([]);
    await round(REACHED, scoring(9, 8), ["brief.md"]);
    expect(seen[0].files).toEqual(["named/1-brief.md"]);
  });
});

describe("the real command", () => {
  const CLI = resolve(import.meta.dir, "../src/cli/index.ts");

  async function until(happened: () => boolean): Promise<void> {
    while (!happened()) await Bun.sleep(20);
  }

  function roundCommand(claude: string) {
    const bin = folder("bin");
    writeFakeBin(bin, "claude", claude);
    prependPath(bin);
    const temp = folder("temp");
    const { PAL_INFERENCE_DISABLED: _, ...env } = process.env;
    const args = ["--scores", REACHED, "--weakest", "w", "--did", "d"];
    const command = Bun.spawn(
      [process.execPath, CLI, "cli", "minimum", "round", ...args],
      {
        cwd: repo,
        env: {
          ...env,
          PAL_AGENT: "claude",
          TMPDIR: temp,
          TEMP: temp,
        },
        stdout: "pipe",
      }
    );
    const copies = () =>
      readdirSync(temp).filter((name) => name.startsWith("pal-reader"));

    return { command, copies, bin };
  }

  test("has the agent's own model read the copy and stores its scores", async () => {
    initRepo();
    start();
    const reply = {
      scores: [
        { dimension: "clarity", score: 9, reason: "r" },
        { dimension: "proof", score: 5, reason: "r" },
      ],
      worst: "w",
    };
    const { command, copies } = roundCommand(
      `console.log(${JSON.stringify(JSON.stringify({ type: "result", result: JSON.stringify(reply) }))});`
    );
    const output = await new Response(command.stdout).text();
    expect(output).toContain("Its scores decide, and proof is at 5/10 (target 8/10).");
    expect(stored()?.rounds?.[0].reader?.scores).toBe("clarity: 9/10, proof: 5/10");
    expect(copies()).toEqual([]);
  });

  test.skipIf(process.platform === "win32")(
    "leaves no copy behind when it is cut off, and has used one check",
    async () => {
      initRepo();
      start();
      const { command, copies, bin } = roundCommand(
        `import { existsSync, writeFileSync } from "node:fs";
         const dir = process.cwd();
         writeFileSync(import.meta.dir + "/reading", dir);
         for (let i = 0; i < 100 && existsSync(dir); i++) await Bun.sleep(50);`
      );
      await until(() => existsSync(resolve(bin, "reading")));
      expect(copies()).toHaveLength(1);
      command.kill("SIGTERM");
      await command.exited;
      expect(copies()).toEqual([]);
      expect(stored()).toMatchObject({ readerChecks: 1, rounds: [{ scores: REACHED }] });
    }
  );
});
