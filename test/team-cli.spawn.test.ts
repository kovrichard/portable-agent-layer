import { beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { usePalCrypto } from "./lib/pal-crypto";
import { freshTestDir } from "./lib/test-home";

usePalCrypto();

const CLI = resolve(import.meta.dir, "../src/cli/index.ts");
let dir: string;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
});

function pal(person: string, ...args: string[]) {
  const run = spawnSync("bun", [CLI, "cli", ...args], {
    env: { ...process.env, PAL_HOME: resolve(dir, person), PAL_SKIP_DOCTOR: "1" },
    encoding: "utf-8",
  });

  return { ok: run.status === 0, out: `${run.stdout}${run.stderr}` };
}

function setUp(person: string) {
  expect(
    pal(person, "sync", "setup", "--store", resolve(dir, `${person}-store`)).ok
  ).toBe(true);
}

test("an owner creates a team, adds a colleague, who joins; a writer may not add; removal shows", () => {
  setUp("alex");
  setUp("nora");
  const keys = resolve(dir, "nora.json");
  writeFileSync(keys, pal("nora", "team", "identity", "--json").out);
  const nora = JSON.parse(pal("nora", "team", "identity", "--json").out).member as string;
  const teamStore = resolve(dir, "team-store");

  const created = pal("alex", "team", "create", "acmecorp", "--store", teamStore);
  expect(created.out).toContain("Team acmecorp created");
  const team = created.out.match(/created: ([0-9a-f]{32})/)?.[1] as string;

  expect(pal("nora", "team", "join", "--team", team, "--store", teamStore).out).toContain(
    "You are not a member"
  );
  expect(pal("alex", "team", "add", keys, "--role", "writer").out).toContain(
    `Added ${nora} as writer`
  );
  expect(pal("nora", "team", "join", "--team", team, "--store", teamStore).out).toContain(
    "Joined acmecorp (2 members)"
  );

  const members = pal("nora", "team", "members").out;
  expect(members).toContain(`${nora}  writer  (you)`);
  expect(members).toContain("owner");

  const refused = pal("nora", "team", "add", keys, "--role", "reader");
  expect(refused.ok).toBe(false);
  expect(refused.out).toContain("may not manage members");

  expect(pal("alex", "team", "remove", nora).ok).toBe(true);
  expect(pal("nora", "team", "members").out).not.toContain("(you)");
});

test("a joiner refuses a store whose genesis is not the team id it was given", () => {
  setUp("alex");
  setUp("nora");
  const teamStore = resolve(dir, "team-store");
  pal("alex", "team", "create", "acmecorp", "--store", teamStore);

  const wrong = pal(
    "nora",
    "team",
    "join",
    "--team",
    "0".repeat(32),
    "--store",
    teamStore
  );
  expect(wrong.ok).toBe(false);
  expect(wrong.out).toContain("wrong-team");
});
