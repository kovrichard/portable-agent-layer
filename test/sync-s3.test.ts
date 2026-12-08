import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { railPhases, syncCommandWith } from "../src/cli/sync";
import { LiveRail } from "../src/cli/ui/live";
import { createStyle } from "../src/cli/ui/style";
import { readAccount, storeConfigOf, storeWhere } from "../src/sync/account";
import { runSync } from "../src/sync/run";
import { readSyncStatus } from "../src/sync/status";
import type { PhaseRunner, SyncPhase } from "../src/sync/sync";
import { runCommand } from "../src/tools/lib/command";
import { fakeS3 } from "./lib/fake-s3";
import { freshTestDir } from "./lib/test-home";

const GOALS = "telos/GOALS.md";
const KEY_LINE = /^ {2}([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/gm;

let dir: string;
const server = fakeS3("bucket");
const homes = { A: "", B: "" };
type Machine = keyof typeof homes;

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  homes.A = resolve(dir, "a");
  homes.B = resolve(dir, "b");
  server.reset();
  const credentials = resolve(dir, "aws-credentials");
  writeFileSync(
    credentials,
    "[pal-sync]\naws_access_key_id = AKID\naws_secret_access_key = secret\n"
  );
  process.env.AWS_SHARED_CREDENTIALS_FILE = credentials;
  process.env.AWS_CONFIG_FILE = resolve(dir, "aws-config");
});

const where = () =>
  `s3://bucket/pal?profile=pal-sync&endpoint=${encodeURIComponent(server.endpoint)}`;

function put(machine: Machine, path: string, text: string): void {
  const file = resolve(homes[machine], path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

async function cli(machine: Machine, args: string[], recoveryKey = "") {
  process.env.PAL_HOME = homes[machine];
  const lines: string[] = [];
  const capture = (...parts: unknown[]) => {
    lines.push(parts.join(" "));
  };
  const log = spyOn(console, "log").mockImplementation(capture);
  const error = spyOn(console, "error").mockImplementation(capture);

  try {
    const command = syncCommandWith({
      home: () => homes[machine],
      readRecoveryKey: async () => recoveryKey,
      sync: runSync,
    });
    const code = await runCommand(command, args, ["pal", "cli", "sync"]);

    return { code, out: lines.join("\n") };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

const keyIn = (out: string) => (out.match(KEY_LINE) ?? []).map((l) => l.trim()).join("-");

describe("an S3 store named on the command line", () => {
  test("keeps the bucket, the prefix without slashes, the profile and the endpoint", () => {
    expect(
      storeConfigOf("s3://my-bucket//pal/sync/?profile=p&endpoint=http://x:9", String)
    ).toEqual({
      kind: "s3",
      bucket: "my-bucket",
      prefix: "pal/sync",
      profile: "p",
      endpoint: "http://x:9",
    });
  });

  test("leaves out the settings it was not given", () => {
    expect(storeConfigOf("s3://my-bucket", String)).toEqual({
      kind: "s3",
      bucket: "my-bucket",
      prefix: "",
    });
  });

  test("is written back the way it can be typed again", () => {
    for (const typed of ["s3://b/pal?profile=p", "s3://b/", where()])
      expect(storeConfigOf(storeWhere(storeConfigOf(typed, String)), String)).toEqual(
        storeConfigOf(typed, String)
      );
  });
});

describe("two machines syncing through S3", () => {
  test("set up on one, joined on the other, a file reaches the second", async () => {
    const setup = await cli("A", ["setup", "--store", where()]);
    expect(setup.code).toBe(0);
    expect(setup.out).toContain(
      `Add a machine: pal cli sync join --store "s3://bucket/pal?`
    );

    expect((await cli("B", ["join", "--store", where()], keyIn(setup.out))).code).toBe(0);
    put("A", GOALS, "# Goals\n");
    expect((await cli("A", ["run"])).code).toBe(0);
    expect((await cli("B", ["run"])).code).toBe(0);

    expect(readFileSync(resolve(homes.B, GOALS), "utf-8")).toBe("# Goals\n");
    const keys = [...server.objects.keys()];
    expect(keys).toContain("pal/account/check");
    expect(keys.every((key) => key.startsWith("pal/"))).toBe(true);
  });

  test("the account file names the profile, never the key", async () => {
    await cli("A", ["setup", "--store", where()]);
    const saved = readFileSync(
      resolve(homes.A, "state", "sync", "account.json"),
      "utf-8"
    );

    expect(readAccount(homes.A)?.store).toMatchObject({
      kind: "s3",
      profile: "pal-sync",
    });
    expect(saved).not.toContain("AKID");
    expect(saved).not.toContain("secret");
  });

  test("status names the S3 store", async () => {
    await cli("A", ["setup", "--store", where()]);

    expect((await cli("A", ["status"])).out).toContain("Store: S3 s3://bucket/pal?");
  });

  test("a profile with no key is refused outside a terminal, naming the profile and asking for a terminal", async () => {
    const setup = await cli("A", ["setup", "--store", "s3://bucket/pal?profile=nobody"]);

    expect(setup.code).not.toBe(0);
    expect(setup.out).toContain(
      'No AWS keys for s3://bucket (AWS profile "nobody") on this machine. Run the same command yourself in a terminal'
    );
  });
});

async function joinedPair() {
  const setup = await cli("A", ["setup", "--store", where()]);
  await cli("B", ["join", "--store", where()], keyIn(setup.out));
}

function recordedPhases() {
  const seen: [SyncPhase, number][] = [];
  const phase: PhaseRunner = async (name, work) => {
    seen.push([name, await work()]);
  };

  return { seen, phase };
}

describe("a sync run reports its progress", () => {
  test("each phase in order, with how many items it moved", async () => {
    await joinedPair();
    put("A", GOALS, "# Goals\n");
    await runSync(homes.A);
    const { seen, phase } = recordedPhases();
    await runSync(homes.B, phase);

    expect(seen.map(([name]) => name)).toEqual([
      "upload-logs",
      "take-in-logs",
      "take-in-files",
      "upload-files",
    ]);
    expect(Object.fromEntries(seen)["take-in-files"]).toBeGreaterThanOrEqual(1);
    expect(readFileSync(resolve(homes.B, GOALS), "utf-8")).toBe("# Goals\n");
  });

  test("the hand-run command prints one line per phase", async () => {
    await joinedPair();
    put("A", GOALS, "# Goals\n");
    let out = "";
    const rail = new LiveRail(
      createStyle({ rich: false, color: "none", unicode: true, width: 80 }),
      (text) => {
        out += text;
      }
    );
    await runSync(homes.A, railPhases(rail));

    expect(out.trim().split("\n")).toEqual([
      expect.stringMatching(/^ok {3}Upload logs: \d+ file\(s\) with new lines$/),
      expect.stringMatching(/^ok {3}Take in logs: \d+ line\(s\) from other machines$/),
      expect.stringMatching(/^ok {3}Take in files: \d+ file\(s\) written$/),
      expect.stringMatching(/^ok {3}Upload files: [1-9]\d* changed file\(s\)$/),
    ]);
  });

  test("a run with nothing new fetches no file key or path", async () => {
    await joinedPair();
    put("A", GOALS, "# Goals\n");
    await runSync(homes.A);
    await runSync(homes.B);
    server.requests.length = 0;
    await runSync(homes.B);
    const fetched = server.requests
      .filter((r) => r.method === "GET" && r.key)
      .map((r) => r.key.split("/")[1]);

    expect(fetched).not.toContain("key");
    expect(fetched).not.toContain("path");
  });

  test("the status file says idle after a run and holds no notice", async () => {
    await joinedPair();
    await runSync(homes.A);

    expect(readSyncStatus(homes.A)).toMatchObject({ running: false, notice: null });
  });

  test("a run that fails records the failure for the statusline and still throws", async () => {
    await joinedPair();
    writeFileSync(process.env.AWS_SHARED_CREDENTIALS_FILE ?? "", "");

    await expect(runSync(homes.A)).rejects.toThrow('the AWS profile "pal-sync"');
    expect(readSyncStatus(homes.A).notice).toStartWith(
      'failing: the AWS profile "pal-sync"'
    );
  });
});
