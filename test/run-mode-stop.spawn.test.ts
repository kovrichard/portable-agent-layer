import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, readEvents, scopeOf } from "../src/progress/progress-tree";
import { attachGitProgress } from "../src/progress/progress-tree-git";
import { newRun, writeRun } from "../src/safety/run-mode";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const HOOKS = resolve(import.meta.dir, "../src/hooks");
let repo: string;

function git(...args: string[]): string {
  const result = spawnSync("git", ["-C", repo, ...args], { encoding: "utf-8" });
  if (result.status !== 0) throw new Error(result.stderr);

  return result.stdout.trim();
}

function commit(subject: string) {
  writeFileSync(resolve(repo, `${subject.replace(/\W/g, "-")}.txt`), subject);
  git("add", "-A");
  git("commit", "-q", "-m", subject);
}

function transcriptWithoutCommands(): string {
  const path = resolve(repo, "..", "transcript.jsonl");
  writeFileSync(path, JSON.stringify({ type: "user", message: { content: "go" } }));

  return path;
}

function stop(reply = "Working on the next task.", continued = false) {
  return spawnSync(
    "bun",
    ["run", resolve(HOOKS, "StopOrchestrator.ts"), "--agent=claude"],
    {
      input: JSON.stringify({
        session_id: "night",
        cwd: repo,
        last_assistant_message: reply,
        transcript_path: transcriptWithoutCommands(),
        stop_hook_active: continued,
      }),
      encoding: "utf-8",
      cwd: repo,
      env: process.env,
    }
  );
}

function attachedCommits(): string[] {
  return readEvents()
    .map((e) => e as unknown as Record<string, unknown>)
    .filter((e) => e.type === "attach" && e.kind === "commit")
    .map((e) => String(e.label));
}

beforeEach(() => {
  const dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = dir;
  repo = resolve(dir, "repo");
  mkdirSync(repo, { recursive: true });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "me@example.com");
  git("config", "user.name", "me");
  commit("initial");
});

function startUnattendedRun() {
  const now = new Date();
  writeRun(
    newRun({
      kind: "unattended",
      scope: scopeOf(repo),
      until: new Date(now.getTime() + 3_600_000),
      now,
    })
  );
}

function optIntoClaimSendBack() {
  const memory = resolve(process.env.PAL_HOME as string, "memory");
  mkdirSync(memory, { recursive: true });
  writeFileSync(
    resolve(memory, "pal-settings.json"),
    JSON.stringify({ dynamicContext: { claimCheckBlocks: true } })
  );
}

const CLAIM_SENT_BACK = "Your reply claims what no command in this turn showed";
const KEEP_WORKING = "the user is not here to take a reply";

describe("a stop held by an unattended run", () => {
  test("still attaches the commits made since the last turn", () => {
    appendEvent(scopeOf(repo), "n1", "open", { title: "Night", parent: null });
    attachGitProgress(repo);
    commit("feat: night step");
    startUnattendedRun();

    const proc = stop();

    expect(proc.stdout).toContain('"decision":"block"');
    expect(attachedCommits()).toEqual(["feat: night step"]);
  });

  test("leaves the next reply to the claim check, which sends it back once", () => {
    optIntoClaimSendBack();
    startUnattendedRun();

    expect(stop().stdout).toContain(KEEP_WORKING);
    expect(stop("Fixed it. All tests pass.", true).stdout).toContain(CLAIM_SENT_BACK);
    expect(stop("Fixed it. All tests pass.", true).stdout).toContain(KEEP_WORKING);
  });
});

describe("a stop before a minimum run's floor", () => {
  function startMinimumRun(untilOffsetMs: number, latestEndOffsetMs?: number) {
    const now = new Date();
    const after = (ms: number) => new Date(now.getTime() + ms);
    writeRun(
      newRun({
        kind: "minimum",
        scope: scopeOf(repo),
        until: after(untilOffsetMs),
        now: after(-3_600_000),
        goal: "a tight launch post",
        bar: ["clarity: 9/10, reread against the brief"],
        latestEnd: latestEndOffsetMs === undefined ? undefined : after(latestEndOffsetMs),
      })
    );
  }

  test("is sent back with the goal, the bar and a lens, even when the reply asks", () => {
    startMinimumRun(3_600_000);

    const out = stop("Want me to also draft the email?").stdout;

    expect(out).toContain('"decision":"block"');
    expect(out).toContain("a tight launch post");
    expect(out).toContain('lens \\"recheck\\"');
    expect(out).toContain("Questions belong in the intake");
  });

  test("past the floor is sent back once to wrap up, then let through", () => {
    startMinimumRun(-60_000);

    expect(stop().stdout).toContain("the floor is reached");
    expect(stop("Summary.", true).stdout).not.toContain('"decision":"block"');
  });

  test("past the floor is sent back every time while a target keeps the run going", () => {
    startMinimumRun(-60_000, 3_600_000);

    for (const active of [false, true])
      expect(stop("Done.", active).stdout).toContain(
        "but clarity has no score yet (target 9/10)"
      );
  });
});

describe("a stop sent back by the claim check", () => {
  test("still attaches the commits made since the last turn", () => {
    optIntoClaimSendBack();
    appendEvent(scopeOf(repo), "n1", "open", { title: "Fix", parent: null });
    attachGitProgress(repo);
    commit("fix: parser");

    const proc = stop("Fixed the parser. All tests pass.");

    expect(proc.stdout).toContain(CLAIM_SENT_BACK);
    expect(attachedCommits()).toEqual(["fix: parser"]);
  });
});
