import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { StoreConfig } from "../src/sync/account";
import { awsCredentials, saveAwsProfile } from "../src/sync/aws-credentials";
import { type Asker, ensureS3Credentials } from "../src/sync/credential-setup";
import { freshTestDir } from "./lib/test-home";

const KEY_ID = ["AK", "IA", "TESTONLY0000000"].join("");
const SECRET = ["not", "a", "real", "secret"].join("-");
let home: string;
const env = {};

beforeEach(() => {
  home = freshTestDir(import.meta.file);
});

const s3 = (profile?: string): StoreConfig => ({
  kind: "s3",
  bucket: "acme-pal",
  prefix: "team",
  ...(profile ? { profile } : {}),
});

function asker(answers: string[], interactive = true) {
  const asked: string[] = [];
  const next = async (q: string) => {
    asked.push(q);

    return answers.shift() ?? "";
  };
  const ask: Asker = { interactive, visible: next, hidden: next };

  return { ask, asked };
}

describe("ensureS3Credentials", () => {
  test("a folder store, or an S3 store that can already sign, is left as it is and asks nothing", async () => {
    const { ask, asked } = asker([]);
    const folder: StoreConfig = { kind: "dir", path: "/x" };
    saveAwsProfile("ready", { accessKeyId: KEY_ID, secretAccessKey: SECRET }, env, home);

    expect(await ensureS3Credentials(folder, ask, env, home)).toBe(folder);
    expect(await ensureS3Credentials(s3("ready"), ask, env, home)).toEqual(s3("ready"));
    expect(asked).toEqual([]);
  });

  test("outside a terminal it refuses and asks for nothing", async () => {
    const { ask, asked } = asker([KEY_ID, SECRET], false);

    await expect(ensureS3Credentials(s3(), ask, env, home)).rejects.toThrow(
      "No AWS keys for s3://acme-pal on this machine. Run the same command yourself in a terminal"
    );
    expect(asked).toEqual([]);
  });

  test("in a terminal it asks hidden, saves a pal-<bucket> profile with the region, and names it", async () => {
    const { ask, asked } = asker([` ${KEY_ID} `, SECRET, ""]);
    const store = await ensureS3Credentials(s3(), ask, env, home);

    expect(store).toEqual(s3("pal-acme-pal"));
    expect(asked).toEqual([
      "AWS access key id for s3://acme-pal: ",
      "AWS secret access key: ",
      "Bucket region (us-east-1): ",
    ]);
    expect(awsCredentials("pal-acme-pal", env, home)).toMatchObject({
      accessKeyId: KEY_ID,
      secretAccessKey: SECRET,
      region: "us-east-1",
    });
  });

  test("empty answers save nothing", async () => {
    const { ask } = asker([KEY_ID, "  "]);

    await expect(ensureS3Credentials(s3("named"), ask, env, home)).rejects.toThrow(
      "No keys were entered, so nothing was saved"
    );
    expect(() => awsCredentials("named", env, home)).toThrow();
  });
});

describe("saveAwsProfile", () => {
  test("replaces only its own section, keeps the rest of the file, and is readable by its owner only", () => {
    const file = resolve(home, ".aws", "credentials");
    mkdirSync(resolve(home, ".aws"), { recursive: true });
    writeFileSync(
      file,
      "# mine\n[default]\naws_access_key_id = keep\naws_secret_access_key = keep\n\n[pal-x]\naws_access_key_id = old\naws_secret_access_key = old\n[after]\nx = 1\n"
    );

    saveAwsProfile(
      "pal-x",
      { accessKeyId: KEY_ID, secretAccessKey: SECRET, region: "eu-central-1" },
      env,
      home
    );
    saveAwsProfile(
      "default",
      { accessKeyId: "d", secretAccessKey: "d", region: "eu-west-1" },
      env,
      home
    );

    expect(readFileSync(file, "utf-8")).toBe(
      `# mine\n[after]\nx = 1\n\n[pal-x]\naws_access_key_id = ${KEY_ID}\naws_secret_access_key = ${SECRET}\n\n[default]\naws_access_key_id = d\naws_secret_access_key = d\n`
    );
    expect(readFileSync(resolve(home, ".aws", "config"), "utf-8")).toBe(
      "[profile pal-x]\nregion = eu-central-1\n\n[default]\nregion = eu-west-1\n"
    );

    if (process.platform !== "win32") expect(statSync(file).mode & 0o077).toBe(0);
  });
});
