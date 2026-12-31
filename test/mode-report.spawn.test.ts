import { beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent, eventsSince } from "../src/bronze/events";
import { modeCommand, reportFor } from "../src/cli/mode";
import { reload, settingsPath } from "../src/core/settings";
import { appendTurn } from "../src/opinions/adaptation-turns";
import { writeProject } from "../src/progress/projects";
import { loggedReverts, revertsTable } from "../src/silver/reverts";
import { verifySilver } from "../src/silver/silver";
import { runCommand } from "../src/tools/lib/command";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

let repo: string;

beforeEach(() => {
  const home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(home, "pal");
  mkdirSync(resolve(home, "pal"), { recursive: true });
  writeFileSync(settingsPath(), "{}");
  reload();
  repo = resolve(home, "shop");
  mkdirSync(repo);
  git("init", "-q", "-b", "main");
  const now = new Date().toISOString();
  writeProject({
    name: "shop",
    path: repo,
    status: "active",
    created: now,
    updated: now,
  });
});

function git(...args: string[]): string {
  const identity = [
    "user.name=Ada",
    "user.email=ada@example.test",
    "commit.gpgsign=false",
  ];
  const result = spawnSync("git", [...identity.flatMap((v) => ["-c", v]), ...args], {
    cwd: repo,
    encoding: "utf-8",
  });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);

  return result.stdout.trim();
}

function commit(name: string): string {
  writeFileSync(resolve(repo, name), name);
  git("add", "-A");
  git("commit", "-q", "-m", `test: ${name}`);

  return git("rev-parse", "--short", "HEAD");
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

function beProactive() {
  appendEvent(
    "setting",
    { key: "mode.projects.shop", change: "set" },
    { ts: minutesAgo(60).toISOString(), content: { value: "proactive" } }
  );
}

function listAndAnswer(...commits: string[]) {
  const reply = `Done without being asked:\n${commits.map((c) => `- \`${c}\`: x`).join("\n")}`;
  appendEvent(
    "reply",
    {},
    {
      ts: minutesAgo(10).toISOString(),
      session: "s",
      project: "shop",
      content: { reply },
    }
  );
  const answeredAt = minutesAgo(5);
  const answer = { session: "s", message: "ok", replyEnd: "", reaction: "approved" };
  appendEvent("turn", {}, { ts: answeredAt.toISOString(), session: "s" });
  appendTurn({ ...answer, issue: "" }, answeredAt);
}

const outcomes = () =>
  Object.fromEntries(
    (reportFor("shop")?.commits ?? []).map((c) => [c.commit, c.outcome])
  );

describe("pal cli mode report on a real repository", () => {
  test("reads git's reverts in before it judges, and a revert of the revert", () => {
    const [first, tests, dropped] = [commit("first"), commit("tests"), commit("dropped")];
    git("reset", "-q", "--hard", "HEAD~1");
    beProactive();
    listAndAnswer(first, tests, dropped);
    expect(outcomes()).toEqual({ [first]: "kept", [tests]: "kept", [dropped]: "gone" });

    git("revert", "--no-edit", tests);
    expect(outcomes()).toEqual({
      [first]: "kept",
      [tests]: "reverted",
      [dropped]: "gone",
    });
    expect(reportFor("shop")).toMatchObject({ judged: 2, kept: 1 });
    expect(verifySilver(revertsTable).every((month) => month.matches)).toBe(true);
    expect(loggedReverts().map(({ reverts }) => reverts.length)).toEqual([1]);
    expect(eventsSince("commit", minutesAgo(90))).toHaveLength(3);

    git("revert", "--no-edit", "HEAD");
    expect(outcomes()[tests]).toBe("kept");
  });

  test("prints the report, or how to start when the project was never proactive", async () => {
    const printed: string[] = [];
    const log = spyOn(console, "log").mockImplementation((line) => printed.push(line));
    const run = (...args: string[]) =>
      runCommand(modeCommand, args, ["pal", "cli", "mode"]);

    expect(await run("report", "shop")).toBe(0);
    beProactive();
    listAndAnswer(commit("tests"));
    await run("report", "shop", "--json");
    await run("report", "shop");
    const error = spyOn(console, "error").mockImplementation((line) =>
      printed.push(line)
    );
    expect(await run("report", "nowhere")).not.toBe(0);
    log.mockRestore();
    error.mockRestore();

    expect(printed[0]).toBe(
      "shop was never set to proactive. To do it: pal cli settings set mode.projects.shop proactive"
    );
    expect(JSON.parse(printed[1])).toMatchObject({ judged: 1, kept: 1 });
    expect(printed[2].split("\n")[1]).toStartWith("Kept: 1 of 1 unasked commits (100%)");
    expect(printed.slice(3).join("\n")).toContain("no project is named nowhere");
  });
});
