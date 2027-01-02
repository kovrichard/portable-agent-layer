import { beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  allowGitInTheRealRepository,
  gitSettingsAsEnv,
  refusedRepository,
  sharedGitDir,
} from "./lib/real-repository";
import { freshTestDir, outsideRepoHome } from "./lib/test-home";

const REFUSAL = "tests-may-not-run-git-in-the-real-repository";

function git(cwd: string, args: string[], env: Record<string, string> = {}) {
  const run = Bun.spawnSync(["git", ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });

  return { code: run.exitCode, said: `${run.stdout}${run.stderr}` };
}

describe("git started by a test", () => {
  test("is refused in the repository the tests live in, also with an explicit GIT_DIR", () => {
    const gitDir = sharedGitDir(import.meta.dir) as string;
    const elsewhere = freshTestDir(import.meta.file);

    for (const tried of [
      git(import.meta.dir, ["rev-parse", "--git-dir"]),
      git(resolve(import.meta.dir, ".."), ["status", "--short"]),
      git(elsewhere, ["status", "--short"], { GIT_DIR: gitDir }),
    ]) {
      expect(tried.code).not.toBe(0);
      expect(tried.said).toContain(REFUSAL);
    }
  });
});

describe("a test that reads the real repository on purpose", () => {
  const readHead = () => git(import.meta.dir, ["rev-parse", "--git-dir"]).code;

  test("says so first", () => {
    allowGitInTheRealRepository();
    expect(readHead()).toBe(0);
  });

  test("lets no later test in", () => {
    expect(readHead()).not.toBe(0);
  });
});

describe("a refused repository", () => {
  let root: string;
  let main: string;
  let refused: Record<string, string>;

  beforeAll(() => {
    root = freshTestDir(import.meta.file);
    main = resolve(root, "main");
    mkdirSync(resolve(main, "sub"), { recursive: true });
    mkdirSync(resolve(root, "fixture"));
    git(main, ["init", "-q"]);
    git(resolve(root, "fixture"), ["init", "-q"]);
    git(main, [
      ...["-c", "user.name=t", "-c", "user.email=t@example.com"],
      ...["commit", "-q", "--allow-empty", "-m", "first"],
    ]);
    git(main, ["worktree", "add", "-q", "../linked"]);
    refused = gitSettingsAsEnv(refusedRepository(resolve(main, ".git")));
  });

  test.each([
    "config user.email t@example.com",
    "config --unset core.bare",
    "remote add origin /nowhere",
    "worktree add -q ../another",
  ])("keeps its config through git %s", (command) => {
    const args = command.split(" ");
    const config = resolve(main, ".git", "config");
    const before = readFileSync(config, "utf-8");

    for (const folder of ["main", "main/sub", "linked"])
      expect(git(resolve(root, folder), args, refused).said).toContain(REFUSAL);
    expect(readFileSync(config, "utf-8")).toBe(before);
  });

  test("leaves every other repository alone", () => {
    const fixture = resolve(root, "fixture");
    expect(git(fixture, ["config", "user.email", "t@example.com"], refused).code).toBe(0);
    expect(git(fixture, ["config", "user.email"], refused).said).toBe("t@example.com\n");
  });
});

describe("the git folder a checkout shares with its worktrees", () => {
  test("is found from a linked worktree", () => {
    const root = freshTestDir(import.meta.file);
    const common = resolve(root, "main", ".git");
    const linked = resolve(common, "worktrees", "wt");
    mkdirSync(linked, { recursive: true });
    writeFileSync(resolve(linked, "commondir"), "../..\n");
    mkdirSync(resolve(root, "wt", "sub"), { recursive: true });
    writeFileSync(resolve(root, "wt", ".git"), `gitdir: ${linked}\n`);
    expect(sharedGitDir(resolve(root, "wt", "sub"))).toBe(common);
  });

  test("is null outside any checkout", () => {
    const outside = outsideRepoHome(import.meta.file);
    mkdirSync(outside, { recursive: true });
    expect(sharedGitDir(outside)).toBeNull();
  });
});
