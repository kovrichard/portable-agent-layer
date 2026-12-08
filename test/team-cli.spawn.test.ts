import { beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { filesHash } from "../src/team/team-skills";
import { removeOnceReleased } from "./lib/remove-once-released";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const CLI = resolve(import.meta.dir, "../src/cli/index.ts");
let dir: string;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
});

function pal(person: string, ...args: string[]) {
  const run = spawnSync("bun", [CLI, "cli", ...args], {
    env: {
      ...process.env,
      ...agentDirs(person),
      PAL_HOME: resolve(dir, person),
      PAL_SKIP_DOCTOR: "1",
    },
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
  const noraLog = resolve(dir, "nora", "records", "bronze", "team", team, "log.jsonl");
  const rows = readFileSync(noraLog, "utf-8").trim().split("\n");
  expect(rows).toHaveLength(3);
  expect(rows[2]).toContain(nora);

  const members = pal("nora", "team", "members").out;
  expect(members).toContain(`${nora}  writer  (you)`);
  expect(members).toContain("owner");

  const refused = pal("nora", "team", "add", keys, "--role", "reader");
  expect(refused.ok).toBe(false);
  expect(refused.out).toContain("may not manage members");

  expect(pal("alex", "team", "remove", nora).ok).toBe(true);
  expect(pal("nora", "team", "members").out).not.toContain("(you)");
});

function agentDirs(person: string) {
  const root = resolve(dir, person, "agents-home");
  mkdirSync(resolve(root, "claude", "skills"), { recursive: true });

  return {
    PAL_CLAUDE_DIR: resolve(root, "claude"),
    PAL_CURSOR_DIR: resolve(root, "cursor"),
    PAL_CODEX_DIR: resolve(root, "codex"),
    PAL_GEMINI_DIR: resolve(root, "gemini"),
    PAL_COPILOT_DIR: resolve(root, "copilot"),
    PAL_OPENCODE_DIR: resolve(root, "opencode"),
    PAL_AGENTS_DIR: resolve(root, "agents"),
  };
}

test("a published team skill reaches a colleague at their sync, installs once they approve it, and they can turn it off", () => {
  setUp("alex");
  setUp("nora");
  const teamStore = resolve(dir, "team-store");
  const keys = resolve(dir, "nora.json");
  writeFileSync(keys, pal("nora", "team", "identity", "--json").out);
  const team = pal("alex", "team", "create", "ac", "--store", teamStore).out.match(
    /created: ([0-9a-f]{32})/
  )?.[1] as string;
  pal("alex", "team", "add", keys, "--role", "writer");
  pal("nora", "team", "join", "--team", team, "--store", teamStore);
  const skill = resolve(dir, "alex", "skills", "deploy", "SKILL.md");
  mkdirSync(resolve(skill, ".."), { recursive: true });
  writeFileSync(
    skill,
    "---\nname: deploy\ndescription: Deploys the app. Use when asked to deploy, ship or release.\n---\n\nRun the deploy.\n"
  );

  expect(pal("nora", "team", "skill", "publish", "deploy").out).toContain(
    "cannot publish"
  );
  expect(pal("alex", "team", "skill", "publish", "deploy").out).toContain(
    "Published deploy v1"
  );

  expect(pal("nora", "team", "sync").out).toContain(
    "deploy [skill] v1 required: awaiting approval"
  );
  const linked = resolve(dir, "nora", "agents-home", "claude", "skills", "deploy");
  expect(existsSync(resolve(linked, "SKILL.md"))).toBe(false);
  expect(pal("nora", "team", "skill", "approve", "deploy", "--version", "v1").out).toBe(
    "Approved deploy v1: installed\n"
  );
  expect(existsSync(resolve(linked, "SKILL.md"))).toBe(true);
  expect(pal("nora", "team", "skill", "list").out).toContain(
    "deploy [skill] v1 required: installed"
  );
  expect(pal("nora", "team", "skill", "off", "deploy").out).toContain("deploy: off");
  expect(existsSync(linked)).toBe(false);
});

test("approve names the reviewed version, and a newer one published since is refused", () => {
  const { teamStore, team, keys } = teamWithNora();
  pal("alex", "team", "add", keys, "--role", "writer");
  pal("nora", "team", "join", "--team", team, "--store", teamStore);
  const skillDir = resolve(dir, "alex", "skills", "deploy");
  mkdirSync(resolve(skillDir, "tools"), { recursive: true });
  writeFileSync(
    resolve(skillDir, "SKILL.md"),
    "---\nname: deploy\ndescription: Deploys the app. Use when asked to deploy, ship or release.\n---\n\nRun tools/go.ts.\n"
  );
  writeFileSync(resolve(skillDir, "tools", "go.ts"), "console.log('v1');\n");
  pal("alex", "team", "skill", "publish", "deploy");
  pal("nora", "team", "sync");
  writeFileSync(resolve(skillDir, "tools", "go.ts"), "console.log('v2');\n");
  pal("alex", "team", "skill", "publish", "deploy");
  pal("nora", "team", "sync");

  expect(pal("nora", "team", "skill", "approve", "deploy").ok).toBe(false);
  const stale = pal("nora", "team", "skill", "approve", "deploy", "--version", "v1");
  expect(stale.ok).toBe(false);
  expect(stale.out).toContain("is at v2, not v1");
  expect(
    pal("nora", "team", "skill", "approve", "deploy", "--version", "v2").out
  ).toContain("Approved deploy v2");
});

/** Nora's only stream file, where her machine records what she publishes. */
function streamAt(person: string, team: string, member: string): string {
  const root = resolve(dir, person, "records", "bronze", "team", team, "streams", member);

  return resolve(root, readdirSync(root)[0]);
}

const noraStream = (team: string, nora: string) => streamAt("nora", team, nora);

test("a removed writer's earlier work reaches a member who joins after the removal", () => {
  const { teamStore, team, keys, nora } = teamWithNora();
  pal("alex", "team", "define-role", "publisher", "read", "write", "publish");
  pal("alex", "team", "add", keys, "--role", "publisher");
  pal("nora", "team", "join", "--team", team, "--store", teamStore);
  const skill = resolve(dir, "nora", "skills", "deploy", "SKILL.md");
  mkdirSync(resolve(skill, ".."), { recursive: true });
  writeFileSync(skill, "---\nname: deploy\ndescription: Deploys the app.\n---\n\nv1\n");
  pal("nora", "team", "skill", "publish", "deploy");
  expect(pal("nora", "team", "sync").ok).toBe(true);
  expect(pal("alex", "team", "remove", nora).ok).toBe(true);

  setUp("sam");
  const samKeys = resolve(dir, "sam.json");
  writeFileSync(samKeys, pal("sam", "team", "identity", "--json").out);
  pal("alex", "team", "add", samKeys, "--role", "reader");
  pal("sam", "team", "join", "--team", team, "--store", teamStore);

  expect(pal("sam", "team", "sync").ok).toBe(true);
  expect(readFileSync(streamAt("sam", team, nora), "utf-8")).toContain("deploy");
});

test("a publish backdated past a demotion is refused, while the one made before it stays", () => {
  const { teamStore, team, keys, nora } = teamWithNora();
  pal("alex", "team", "add", keys, "--role", "writer");
  pal("alex", "team", "define-role", "publisher", "read", "write", "publish");
  pal("alex", "team", "role", nora, "publisher");
  pal("nora", "team", "join", "--team", team, "--store", teamStore);
  const skill = resolve(dir, "nora", "skills", "deploy", "SKILL.md");
  mkdirSync(resolve(skill, ".."), { recursive: true });
  writeFileSync(skill, "---\nname: deploy\ndescription: Deploys the app.\n---\n\nv1\n");
  expect(pal("nora", "team", "skill", "publish", "deploy").out).toContain("v1");
  pal("nora", "team", "sync");

  expect(pal("alex", "team", "role", nora, "writer").ok).toBe(true);
  const [v1] = readFileSync(noraStream(team, nora), "utf-8").trim().split("\n");
  const files = {
    "SKILL.md": "---\nname: deploy\ndescription: Deploys the app.\n---\n\nv2\n",
  };
  const forged = JSON.parse(v1);
  forged.id = crypto.randomUUID();
  forged.fields = { ...forged.fields, version: 2, hash: filesHash(files) };
  forged.content = { files };
  appendFileSync(noraStream(team, nora), `${JSON.stringify(forged)}\n`);
  pal("nora", "team", "sync");

  expect(pal("alex", "team", "sync").ok).toBe(true);
  const listed = pal("alex", "team", "skill", "list").out;
  expect(listed).toContain("deploy [skill] v1");
  expect(listed).toContain("deploy v2: ");
  expect(listed).toContain("lost the publish right");
});

function teamWithNora(): { teamStore: string; team: string; keys: string; nora: string } {
  setUp("alex");
  setUp("nora");
  const teamStore = resolve(dir, "team-store");
  const keys = resolve(dir, "nora.json");
  writeFileSync(keys, pal("nora", "team", "identity", "--json").out);
  const nora = JSON.parse(readFileSync(keys, "utf-8")).member as string;
  const created = pal("alex", "team", "create", "acmecorp", "--store", teamStore);
  const team = created.out.match(/created: ([0-9a-f]{32})/)?.[1] as string;

  return { teamStore, team, keys, nora };
}

const wrapsTo = (teamStore: string, member: string) =>
  readdirSync(resolve(teamStore, "epoch"), { recursive: true, encoding: "utf-8" }).filter(
    (path) => path.replaceAll("\\", "/").endsWith(`to/${member}`)
  );

/** These fail a store write with a read-only folder, which Windows and root ignore. */
const readOnlyFolders = process.platform !== "win32" && process.getuid?.() !== 0;

test.if(readOnlyFolders)(
  "a new reader's key wraps go up before the entry that admits them, so a failed add can run again",
  () => {
    const { teamStore, team, keys, nora } = teamWithNora();
    chmodSync(resolve(teamStore, "log"), 0o555);
    const failed = pal("alex", "team", "add", keys, "--role", "writer");
    chmodSync(resolve(teamStore, "log"), 0o755);

    expect(failed.ok).toBe(false);
    expect(wrapsTo(teamStore, nora)).toHaveLength(1);
    expect(pal("alex", "team", "add", keys, "--role", "writer").ok).toBe(true);
    expect(
      pal("nora", "team", "join", "--team", team, "--store", teamStore).out
    ).toContain("Joined acmecorp (2 members)");
  }
);

test("team repair puts back deleted log entries and key wraps", () => {
  const { teamStore, team, keys, nora } = teamWithNora();
  pal("alex", "team", "add", keys, "--role", "writer");
  pal("nora", "team", "join", "--team", team, "--store", teamStore);
  expect(pal("nora", "team", "sync").ok).toBe(true);
  const [wrap] = wrapsTo(teamStore, nora);
  removeOnceReleased(resolve(teamStore, "log", "00000002"));
  removeOnceReleased(resolve(teamStore, "epoch", wrap));
  expect(pal("nora", "team", "members").ok).toBe(false);

  expect(pal("alex", "team", "repair").out).toContain("Restored 2 object(s)");
  expect(pal("nora", "team", "members").out).toContain(`${nora}  writer  (you)`);
  expect(pal("nora", "team", "sync").ok).toBe(true);
});

test("team repair replaces a tampered log entry, and a second repair writes nothing", () => {
  const { teamStore, team, keys, nora } = teamWithNora();
  pal("alex", "team", "add", keys, "--role", "writer");
  pal("nora", "team", "join", "--team", team, "--store", teamStore);
  expect(pal("nora", "team", "sync").ok).toBe(true);
  writeFileSync(resolve(teamStore, "log", "00000001"), "garbage");
  expect(pal("nora", "team", "members").ok).toBe(false);

  expect(pal("alex", "team", "repair").out).toContain("Restored 1 object(s)");
  expect(pal("nora", "team", "members").out).toContain(`${nora}  writer  (you)`);
  expect(pal("alex", "team", "repair").out).toContain("Nothing was missing or altered");
});

const epochsIn = (teamStore: string) => readdirSync(resolve(teamStore, "epoch"));

/** The team key alex's newest segment was sealed with, after he publishes and syncs. */
function alexWritesAgain(teamStore: string, version: string): string {
  const skill = resolve(dir, "alex", "skills", "notes", "SKILL.md");
  mkdirSync(resolve(skill, ".."), { recursive: true });
  writeFileSync(skill, `---\nname: notes\ndescription: Notes.\n---\n\n${version}\n`);
  expect(pal("alex", "team", "skill", "publish", "notes").ok).toBe(true);
  expect(pal("alex", "team", "sync").ok).toBe(true);
  const alexSegs = resolve(teamStore, "seg", readdirSync(resolve(teamStore, "seg"))[0]);
  const stream = readdirSync(alexSegs)[0];
  const signed = JSON.parse(readFileSync(resolve(alexSegs, stream, "manifest"), "utf-8"));

  return JSON.parse(signed.manifest).segments.at(-1).eid;
}

test("removing a reader replaces the team key, and what is written after never opens with theirs", () => {
  const { teamStore, team, keys, nora } = teamWithNora();
  pal("alex", "team", "add", keys, "--role", "writer");
  pal("nora", "team", "join", "--team", team, "--store", teamStore);
  expect(pal("nora", "team", "sync").ok).toBe(true);
  const firstKey = alexWritesAgain(teamStore, "v1");

  expect(pal("alex", "team", "remove", nora).ok).toBe(true);
  expect(epochsIn(teamStore)).toHaveLength(2);
  expect(wrapsTo(teamStore, nora)).toHaveLength(1);
  const laterKey = alexWritesAgain(teamStore, "v2");
  expect(laterKey).not.toBe(firstKey);
  expect(existsSync(resolve(teamStore, "epoch", laterKey, "to", nora))).toBe(false);
});

test.if(readOnlyFolders)(
  "a removal whose new key failed to go up is caught up at the next sync",
  () => {
    const { teamStore, team, keys, nora } = teamWithNora();
    pal("alex", "team", "add", keys, "--role", "writer");
    pal("nora", "team", "join", "--team", team, "--store", teamStore);
    chmodSync(resolve(teamStore, "epoch"), 0o555);
    const removed = pal("alex", "team", "remove", nora);
    chmodSync(resolve(teamStore, "epoch"), 0o755);

    expect(removed.ok).toBe(false);
    expect(pal("alex", "team", "members").out).not.toContain(nora);
    expect(epochsIn(teamStore)).toHaveLength(1);
    expect(pal("alex", "team", "sync").ok).toBe(true);
    expect(epochsIn(teamStore)).toHaveLength(2);
  }
);

test("a role change that takes read replaces the team key too", () => {
  const { teamStore, team, keys, nora } = teamWithNora();
  pal("alex", "team", "add", keys, "--role", "writer");
  pal("nora", "team", "join", "--team", team, "--store", teamStore);
  pal("alex", "team", "define-role", "drafter", "write");

  expect(pal("alex", "team", "role", nora, "drafter").ok).toBe(true);
  expect(epochsIn(teamStore)).toHaveLength(2);
  expect(wrapsTo(teamStore, nora)).toHaveLength(1);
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
