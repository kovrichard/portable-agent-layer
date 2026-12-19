import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, eventsSince, type LoggedEvent } from "../src/bronze/events";
import { originRemoteFromConfig } from "../src/core/remote";
import { reload } from "../src/core/settings";
import { freshTestDir } from "./lib/test-home";

let dir: string;

function repo(name: string, origin: string): string {
  const root = resolve(dir, name);
  mkdirSync(resolve(root, ".git"), { recursive: true });
  mkdirSync(resolve(root, "src"), { recursive: true });
  writeFileSync(
    resolve(root, ".git", "config"),
    `[core]\n\tbare = false\n[remote "upstream"]\n\turl = https://github.com/other/x.git\n[remote "origin"]\n\turl = ${origin}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`
  );

  return root;
}

function rules(team: unknown) {
  writeFileSync(resolve(dir, "home", "settings.json"), JSON.stringify({ team }));
  reload();
}

const written = (id: string | null): LoggedEvent | undefined =>
  eventsSince("ticket", new Date(0))
    .concat(eventsSince("tool_call", new Date(0)))
    .find((e) => e.id === id);

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(dir, "home");
  mkdirSync(process.env.PAL_HOME, { recursive: true });
  rules({
    share: [{ remote: "github.com/acme/*" }, { project: "docs" }],
    never: [{ project: "acme-salaries" }],
  });
});

const ticket = (cwd: string, project: string) =>
  appendEvent("ticket", { ticket: "t1", status: "open" }, { cwd, project });

describe("the share stamp", () => {
  test("a ticket written in a company repo is stamped, by SSH or HTTPS clone", () => {
    const ssh = repo("app", "git@github.com:acme/app.git");
    const https = repo("api", "https://github.com/acme/api.git");

    expect(written(ticket(resolve(ssh, "src"), "app"))?.share).toBe(true);
    expect(written(ticket(https, "api"))?.share).toBe(true);
  });

  test("activity, a personal fork, a never project and a folder outside git stay unstamped", () => {
    const company = repo("app", "git@github.com:acme/app.git");
    const fork = repo("fork", "git@github.com:alex/app.git");
    const toolCall = appendEvent(
      "tool_call",
      { tool: "Bash" },
      { cwd: company, project: "app" }
    );

    expect(written(toolCall)).toBeDefined();
    expect(written(toolCall)?.share).toBeUndefined();
    expect(written(ticket(fork, "app"))?.share).toBeUndefined();
    expect(written(ticket(company, "acme-salaries"))?.share).toBeUndefined();
    expect(written(ticket(resolve(dir, "home"), "notes"))?.share).toBeUndefined();
  });

  test("a ticket of another project, written from a company repo bound to its own, stays unstamped", () => {
    const company = repo("app", "git@github.com:acme/app.git");
    writeFileSync(
      resolve(dir, "home", "bindings.json"),
      JSON.stringify({ app: company })
    );

    expect(written(ticket(company, "personal"))?.share).toBeUndefined();
    expect(written(ticket(company, "app"))?.share).toBe(true);
  });

  test("a project rule stamps without a remote; no rules stamp nothing", () => {
    const loose = resolve(dir, "loose");
    mkdirSync(loose, { recursive: true });
    expect(written(ticket(loose, "docs"))?.share).toBe(true);

    rules({});
    expect(
      written(ticket(repo("app", "git@github.com:acme/app.git"), "app"))?.share
    ).toBeUndefined();
  });
});

describe("reading origin without starting git", () => {
  test("a linked worktree reads the main repository's config", () => {
    const main = repo("main", "git@github.com:acme/app.git");
    const gitDir = resolve(main, ".git", "worktrees", "wt");
    mkdirSync(gitDir, { recursive: true });
    writeFileSync(resolve(gitDir, "commondir"), "../..\n");
    const worktree = resolve(dir, "wt");
    mkdirSync(worktree, { recursive: true });
    writeFileSync(resolve(worktree, ".git"), `gitdir: ${gitDir}\n`);

    expect(originRemoteFromConfig(worktree)).toBe("github.com/acme/app");
  });

  test("no origin, or no repository, is null", () => {
    const root = resolve(dir, "bare");
    mkdirSync(resolve(root, ".git"), { recursive: true });
    writeFileSync(resolve(root, ".git", "config"), "[core]\n\tbare = false\n");

    expect(originRemoteFromConfig(root)).toBeNull();
    expect(originRemoteFromConfig("/")).toBeNull();
  });
});
