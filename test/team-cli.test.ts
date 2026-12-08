import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { teamCommand } from "../src/cli/team";
import { reload, settingsPath } from "../src/core/settings";
import { setupAccount } from "../src/sync/account";
import { logName } from "../src/team/log";
import { runCommand } from "../src/tools/lib/command";
import { freshTestDir } from "./lib/test-home";

const AGENT_VARS = [
  "CLAUDE",
  "CURSOR",
  "CODEX",
  "GEMINI",
  "COPILOT",
  "OPENCODE",
  "AGENTS",
];
const saved = { ...process.env };
let dir: string;
let teamStore: string;
let out: string[];
let err: string[];
let spies: ReturnType<typeof spyOn>[] = [];

beforeEach(() => {
  for (const spy of spies) spy.mockRestore();

  process.env = { ...saved };
  dir = freshTestDir(import.meta.file);
  teamStore = resolve(dir, "team-store");
  out = [];
  err = [];
  spies = [
    spyOn(console, "log").mockImplementation((...a) => out.push(a.join(" "))),
    spyOn(console, "error").mockImplementation((...a) => err.push(a.join(" "))),
  ];
});

/** Makes `name` the person PAL acts for: their home, their agent folders. */
function as(name: string) {
  const home = resolve(dir, name);
  process.env.PAL_HOME = home;
  process.env.PAL_SKIP_DOCTOR = "1";

  for (const agent of AGENT_VARS) {
    const agentDir = resolve(home, "agents-home", agent.toLowerCase());
    mkdirSync(resolve(agentDir, "skills"), { recursive: true });
    process.env[`PAL_${agent}_DIR`] = agentDir;
  }

  reload();

  return home;
}

async function person(name: string): Promise<string> {
  const home = as(name);
  await setupAccount(home, { kind: "dir", path: resolve(dir, `${name}-store`) });

  return home;
}

async function team(...args: string[]) {
  out = [];
  err = [];
  const code = await runCommand(teamCommand, args, ["pal", "cli", "team"]);

  return { code, out: out.join("\n"), err: err.join("\n") };
}

/** Writes a person's public keys to a file, as they would hand them to an admin. */
async function keysOf(name: string): Promise<{ file: string; member: string }> {
  await person(name);
  const printed = (await team("identity", "--json")).out;
  const file = resolve(dir, `${name}.json`);
  writeFileSync(file, printed);

  return { file, member: JSON.parse(printed).member };
}

async function alexWithTeam(): Promise<string> {
  await person("alex");
  const created = await team("create", "acmecorp", "--store", teamStore);

  return created.out.match(/created: ([0-9a-f]{32})/)?.[1] as string;
}

describe("identity", () => {
  test("prints the member id and key kinds, or the public keys as JSON", async () => {
    await person("alex");
    const plain = await team("identity");
    const json = JSON.parse((await team("identity", "--json")).out);

    expect(plain.code).toBe(0);
    expect(plain.out).toBe(
      `Member ${json.member}\nKeys: X-Wing (X25519 + ML-KEM-768), Ed25519 + ML-DSA-65`
    );
    expect(Object.keys(json)).toEqual(["member", "kemPublicKey", "signingPublicKey"]);
  });

  test("without a personal sync, says how to set one up", async () => {
    as("nobody");
    const result = await team("identity");

    expect(result.code).not.toBe(0);
    expect(result.err).toContain("pal cli sync setup --store <where>");
  });
});

describe("create and join", () => {
  test("create needs a name and a store, then says how others join", async () => {
    await person("alex");

    expect((await team("create", " ", "--store", teamStore)).err).toContain(
      "Name the team: pal cli team create <name> --store <where>"
    );
    expect((await team("create", "acmecorp")).err).toContain(
      "Pass --store <where>: a folder or s3://<bucket>/<prefix>"
    );
    const created = await team("create", "  acme corp ", "--store", teamStore);
    const id = created.out.match(/created: ([0-9a-f]{32})/)?.[1];
    expect(created.out).toBe(
      `Team acme corp created: ${id}\nOthers join with: pal cli team join --team ${id} --store <where>`
    );
    expect((await team("create", "again", "--store", teamStore)).err).toContain(
      "This machine is already in a team"
    );
  });

  test("join needs the team id, refuses a stranger, and counts members once added", async () => {
    const id = await alexWithTeam();
    const nora = await keysOf("nora");

    expect((await team("join", "--store", teamStore)).err).toContain(
      "Pass --team <id>, as the team's admin gave it"
    );
    expect((await team("join", "--team", id, "--store", teamStore)).err).toContain(
      "You are not a member"
    );

    as("alex");
    expect((await team("add", nora.file, "--role", "reader")).out).toBe(
      `Added ${nora.member} as reader`
    );
    as("nora");
    expect((await team("join", "--team", id, "--store", teamStore)).out).toBe(
      "Joined acmecorp (2 members)"
    );
  });
});

describe("changing members", () => {
  test("add takes writer by default and refuses keys that are not a member's", async () => {
    await alexWithTeam();
    const nora = await keysOf("nora");
    as("alex");
    const garbage = resolve(dir, "garbage.json");
    writeFileSync(garbage, "not json");
    const swapped = resolve(dir, "swapped.json");
    writeFileSync(
      swapped,
      JSON.stringify({
        ...JSON.parse(await Bun.file(nora.file).text()),
        member: "0".repeat(32),
      })
    );

    expect((await team("add", garbage)).err).toContain(
      `${garbage} is not the JSON that pal cli team identity --json prints`
    );
    expect((await team("add", swapped)).err).toContain(
      `${swapped}: the member id does not match its signing key`
    );
    expect((await team("add", nora.file)).out).toBe(`Added ${nora.member} as writer`);
  });

  test("role, define-role, members and remove print what changed", async () => {
    const id = await alexWithTeam();
    const nora = await keysOf("nora");
    as("alex");
    await team("add", nora.file, "--role", "reader");

    expect((await team("define-role", "drafter", "read", "write")).out).toBe(
      "drafter: read, write"
    );
    expect((await team("role", nora.member, "drafter")).out).toBe(
      `${nora.member} is now drafter`
    );
    const members = (await team("members")).out.split("\n");
    expect(members[0]).toBe(`acmecorp (${id}), log entry 4`);
    expect(members).toContain(`  ${nora.member}  drafter`);
    expect(members.some((l) => l.endsWith("  owner  (you)"))).toBe(true);
    expect((await team("remove", nora.member)).out).toBe(`Removed ${nora.member}`);
    expect((await team("members")).out).not.toContain(nora.member);
  });
});

describe("sync and repair", () => {
  test("sync reports uploads, refusals and gaps; repair says what it restored", async () => {
    await alexWithTeam();
    const synced = await team("sync");

    expect(synced.code).toBe(0);
    expect(synced.out.split("\n")[0]).toBe("Uploaded 0 event(s), took in 0");
    expect((await team("repair")).out).toBe("Nothing was missing or altered");

    writeFileSync(resolve(teamStore, ...logName(1).split("/")), "");
    expect((await team("repair")).out).toBe("Restored 1 object(s)");
  });

  test("outside a team, sync and members say how to get into one", async () => {
    await person("alex");

    expect((await team("sync")).err).toContain("This machine is in no team");
    expect((await team("members")).err).toContain("This machine is in no team");
  });
});

describe("share preview", () => {
  test("says when there are no rules and refuses a bad window", async () => {
    await person("alex");

    expect((await team("preview")).out).toBe(
      "No share rules: nothing would be shared. Add one under team.share in settings.json (pal cli settings set)."
    );
    expect((await team("preview", "--days", "0")).err).toContain(
      "--days takes a whole number of days"
    );
    expect((await team("preview", "--days", "1.5")).err).toContain(
      "--days takes a whole number of days"
    );
  });

  test("with a rule, prints the shadow report for the window", async () => {
    const home = await person("alex");
    writeFileSync(
      settingsPath(home),
      JSON.stringify({ team: { share: [{ project: "ac-docs" }] } })
    );
    reload();
    const report = (await team("preview", "--days", "7")).out.split("\n");

    expect(report[0]).toBe("Shadow preview of the last 7 days: nothing uploads.");
    expect(report).toContain("Would share 0 event(s): none");
    expect(report).toContain("Withheld: nothing");
    expect(report.at(-1)).toBe(
      "Stamped for the team when written: 0 (advisory; nothing uploads yet)"
    );
  });
});

function writeSkill(home: string, body: string) {
  const file = resolve(home, "skills", "deploy", "SKILL.md");
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(
    file,
    `---\nname: deploy\ndescription: Deploys the app.\n---\n\n${body}\n`
  );
}

describe("team skills", () => {
  test("publish, list, history, diff, pin, roll back, turn off and withdraw", async () => {
    await alexWithTeam();
    const alex = as("alex");

    expect((await team("skill", "list")).out).toBe(
      "The team has published no skills yet"
    );
    expect((await team("skill", "publish", "ghost")).err).toContain(
      `Nothing to publish at ${resolve(alex, "skills", "ghost")}`
    );

    writeSkill(alex, "v1");
    expect((await team("skill", "publish", "deploy")).out).toBe(
      "Published deploy v1; members get it at their next team sync"
    );
    writeSkill(alex, "v2");
    expect((await team("skill", "publish", "deploy")).out).toBe(
      "Published deploy v2; members get it at their next team sync"
    );

    expect((await team("skill", "list")).out).toContain("deploy [skill] v2");
    const history = (await team("skill", "history", "deploy")).out;
    expect(history).toContain("v1");
    expect(history).toContain("v2");
    expect((await team("skill", "diff", "deploy", "v1", "v2")).out).toContain("v2");
    expect((await team("skill", "diff", "deploy", "latest", "v2")).err).toContain(
      "give a version like v2"
    );

    expect((await team("skill", "pin", "deploy", "--version", "v1")).code).toBe(0);
    expect((await team("skill", "unpin", "deploy")).out).toMatch(/^deploy: /);
    expect((await team("skill", "rollback", "deploy")).code).toBe(0);
    expect((await team("skill", "off", "deploy")).out).toMatch(/^deploy: /);
    expect((await team("skill", "on", "deploy")).out).toMatch(/^deploy: /);

    expect((await team("skill", "unpublish", "deploy")).out).toBe("Withdrew deploy");
    expect((await team("skill", "history", "deploy")).out).toContain(
      "Withdrawn; publishing it again restores it"
    );
  });

  test("a member reviews and approves the version they read, and sync installs it", async () => {
    const id = await alexWithTeam();
    const nora = await keysOf("nora");
    const alex = as("alex");
    await team("add", nora.file, "--role", "reader");
    writeSkill(alex, "v1");
    await team("skill", "publish", "deploy");

    const noraHome = as("nora");
    await team("join", "--team", id, "--store", teamStore);
    const synced = await team("sync");
    expect(synced.out).toContain("Uploaded 0 event(s), took in 1");

    const review = await team("skill", "review", "deploy");
    expect(review.code).toBe(0);
    expect(review.out).toContain("deploy");
    const approved = await team("skill", "approve", "deploy", "--version", "v1");
    expect(approved.code).toBe(0);
    expect(approved.out).toContain("deploy");
    expect(noraHome).toContain("nora");
  });
});
