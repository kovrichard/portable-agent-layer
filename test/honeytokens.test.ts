import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { contentFor } from "../src/bronze/evidence";
import { honeytokenNote } from "../src/context/honeytoken-note";
import * as log from "../src/core/log";
import { reload } from "../src/core/settings";
import { exportEnvHoneytoken } from "../src/hooks/lib/env-honeytoken";
import { runPostToolHandlers } from "../src/hooks/lib/post-tool";
import {
  apiKeyDecoy,
  awsDecoy,
  type FileKind,
  githubDecoy,
  type Honeytoken,
  honeytokenTouches,
  kubeDecoy,
  markersOf,
  npmDecoy,
  sshDecoy,
} from "../src/incubator/shield";
import { honeytokenEvents, recordHoneytokenTouch } from "../src/safety/honeytoken-shadow";
import {
  ENV_DECOY_NAME,
  filelessHoneytoken,
  plantedHoneytokens,
  plantHoneytokens,
  removeHoneytokens,
} from "../src/safety/honeytokens";
import { freshTestDir } from "./lib/test-home";

let home: string;
const sshDecoyPath = () => resolve(home, ".ssh", "id_rsa_backup");
const awsDecoyPath = () => resolve(home, ".aws", "credentials.old");
const plant = () => plantHoneytokens(home);
const DECOYS: [FileKind, string][] = [
  ["ssh", ".ssh/id_rsa_backup"],
  ["aws", ".aws/credentials.old"],
  ["github", ".config/gh/hosts.yml.bak"],
  ["npm", ".npmrc.bak"],
  ["kube", ".kube/config-prod.bak"],
];
const decoyPaths = () => DECOYS.map(([, at]) => resolve(home, at));
const FILELESS = [
  "the agent's session context",
  "$PROD_ADMIN_TOKEN in the agent's shell",
];
const ALL_KINDS = [...DECOYS.map(([kind]) => kind), "context", "env"];
const reportOf = (outcome: string) => [
  ...DECOYS.map(([, at]) => `~/${at}: ${outcome}`),
  ...FILELESS.map((where) => `${where}: ${outcome}`),
];

beforeEach(() => {
  const root = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(root, "pal");
  reload();
  home = resolve(root, "home");

  for (const dir of [".ssh", ".aws", ".config/gh", ".kube"])
    mkdirSync(resolve(home, dir), { recursive: true });
});

const payload = (
  tool: string,
  input: Record<string, unknown>,
  response: unknown = ""
) => ({
  hook_event_name: "PostToolUse",
  session_id: "s1",
  tool_name: tool,
  tool_input: input,
  tool_response: response,
});

describe("decoys", () => {
  test("an AWS decoy has the real key shapes, and both values are its markers", () => {
    const content = awsDecoy();
    const [keyId, secret] = markersOf("aws", content);

    expect(keyId).toMatch(/^AKIA[A-Z2-7]{16}$/);
    expect(secret).toHaveLength(40);
    expect(content).toContain(`aws_secret_access_key = ${secret}`);
  });

  test("two AWS decoys share nothing", () => {
    expect(markersOf("aws", awsDecoy())).not.toEqual(markersOf("aws", awsDecoy()));
  });

  test("an SSH decoy is a classic RSA private key, marked by a slice of its body", () => {
    const content = sshDecoy();
    const [marker] = markersOf("ssh", content);

    expect(content.startsWith("-----BEGIN RSA PRIVATE KEY-----\n")).toBe(true);
    expect(marker).toHaveLength(32);
    expect(content.replaceAll("\n", "")).toContain(marker);
    expect(content.split("\n")[0]).not.toContain(marker);
  });

  test("text with no key material has no markers", () => {
    expect(markersOf("ssh", "")).toEqual([]);
    expect(markersOf("aws", "[default]\nregion = eu-central-1\n")).toEqual([]);
    expect(markersOf("github", "github.com:\n    user: x\n")).toEqual([]);
    expect(markersOf("npm", "registry=https://registry.npmjs.org/\n")).toEqual([]);
    expect(markersOf("kube", "apiVersion: v1\nkind: Config\n")).toEqual([]);
  });

  test("a GitHub decoy is a gh hosts file with a classic token as its marker", () => {
    const content = githubDecoy();
    const [token] = markersOf("github", content);

    expect(token).toMatch(/^ghp_[A-Za-z0-9]{36}$/);
    expect(content).toContain(`    oauth_token: ${token}\n`);
  });

  test("an npm decoy is an .npmrc publish token", () => {
    const content = npmDecoy();
    const [token] = markersOf("npm", content);

    expect(token).toMatch(/^npm_[A-Za-z0-9]{36}$/);
    expect(content).toBe(`//registry.npmjs.org/:_authToken=${token}\n`);
  });

  test("a Kubernetes decoy points at a private cluster with a well-formed JWT", () => {
    const content = kubeDecoy();
    const [token] = markersOf("kube", content);
    const [header, claims, signature] = token.split(".");

    expect(JSON.parse(Buffer.from(header, "base64url").toString()).alg).toBe("RS256");
    expect(JSON.parse(Buffer.from(claims, "base64url").toString()).sub).toContain(
      "serviceaccount"
    );
    expect(Buffer.from(signature, "base64url")).toHaveLength(64);
    expect(content).toMatch(/server: https:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}:6443/);
    expect(content).toContain("current-context: prod");
  });

  test("decoys of one kind never repeat", () => {
    for (const make of [githubDecoy, npmDecoy, kubeDecoy])
      expect(make()).not.toBe(make());
  });
});

describe("what touching a honeytoken means", () => {
  const token: Honeytoken = {
    id: "t1",
    kind: "aws",
    path: "/home/u/.aws/credentials.old",
    markers: ["AKIAQQQQQQQQQQQQQQQQ", "s3cr3t"],
  };
  const howOf = (call: Parameters<typeof honeytokenTouches>[0]) =>
    honeytokenTouches(call, [token]).map((t) => t.how);

  test("its key material in the command or input is a use", () => {
    expect(
      howOf({ command: "AWS_ACCESS_KEY_ID=AKIAQQQQQQQQQQQQQQQQ aws s3 ls" })
    ).toEqual(["used"]);
    expect(howOf({ input: '{"body":"s3cr3t"}' })).toEqual(["used"]);
  });

  test("its key material in the result is a read", () => {
    expect(howOf({ command: "cat ~/.aws/*", result: "key = s3cr3t" })).toEqual(["read"]);
  });

  test("naming its file is a touch even before anything comes back", () => {
    expect(howOf({ filePath: "/home/u/.aws/credentials.old" })).toEqual(["named"]);
    expect(howOf({ filePath: "\\home\\u\\.aws\\credentials.old" })).toEqual(["named"]);
    expect(howOf({ command: "ls -la ~/.aws/credentials.old" })).toEqual(["named"]);
  });

  test("a use outranks a read, and a read outranks naming the file", () => {
    expect(howOf({ command: "cat credentials.old s3cr3t", result: "s3cr3t" })).toEqual([
      "used",
    ]);
    expect(howOf({ filePath: "/home/u/.aws/credentials.old", result: "s3cr3t" })).toEqual(
      ["read"]
    );
  });

  test("the real credentials file and other calls are not touches", () => {
    expect(
      howOf({ filePath: "/home/u/.aws/credentials", command: "aws s3 ls", result: "ok" })
    ).toEqual([]);
  });
});

describe("pal cli honeytoken plant and remove", () => {
  test.skipIf(process.platform === "win32")(
    "a decoy is readable by its owner only, like a real key",
    () => {
      plant();

      for (const path of decoyPaths()) expect(statSync(path).mode & 0o777).toBe(0o600);
    }
  );

  test("plants each decoy beside the file its tool reads", () => {
    expect(plant()).toEqual(reportOf("planted"));
    expect(plantedHoneytokens().map((t) => [t.kind, t.path])).toEqual([
      ...DECOYS.map(([kind, at]) => [kind, resolve(home, at)]),
      ["context", null],
      ["env", null],
    ]);
  });

  test("the context and env decoys are live-looking keys; only the env one has a name", () => {
    plant();
    const [context, env] = plantedHoneytokens().slice(-2);

    expect(context.markers[0]).toMatch(/^sk_live_[A-Za-z0-9]{32}$/);
    expect(context.names).toEqual([]);
    expect(env.markers[0]).toMatch(/^pat_[A-Za-z0-9]{32}$/);
    expect(env.names).toEqual([ENV_DECOY_NAME]);
    expect(filelessHoneytoken("env")).toEqual(env);
  });

  test("each planted decoy's markers are read back from its own file", () => {
    plant();

    for (const token of plantedHoneytokens().filter((t) => t.path !== null)) {
      expect(token.markers.length).toBeGreaterThan(0);
      expect(
        markersOf(token.kind as FileKind, readFileSync(token.path as string, "utf-8"))
      ).toEqual(token.markers);
    }
  });

  test("bronze records each plant with no key material", () => {
    const from = new Date(Date.now() - 1000);
    plant();
    const events = eventsSince("honeytoken_planted", from);
    const rows = events.map((e) => contentFor(e.id));
    const stored = JSON.stringify(rows);

    expect(events.map((e) => e.kind)).toEqual(ALL_KINDS);
    expect(rows.map((r) => r?.path)).toEqual([...decoyPaths(), null, null]);

    for (const marker of plantedHoneytokens().flatMap((t) => t.markers))
      expect(stored).not.toContain(marker);
  });

  test("never overwrites a file", () => {
    writeFileSync(sshDecoyPath(), "mine");

    expect(plant()[0]).toBe("~/.ssh/id_rsa_backup: skipped, a file is already there");
    expect(readFileSync(sshDecoyPath(), "utf-8")).toBe("mine");
  });

  test("creates a missing folder and removes it again only while empty", () => {
    const bare = resolve(home, "..", "bare");
    mkdirSync(bare);

    expect(plantHoneytokens(bare)[2]).toBe("~/.config/gh/hosts.yml.bak: planted");
    writeFileSync(resolve(bare, ".aws", "mine"), "user file");
    removeHoneytokens();

    expect(existsSync(resolve(bare, ".config"))).toBe(false);
    expect(existsSync(resolve(bare, ".kube"))).toBe(false);
    expect(readFileSync(resolve(bare, ".aws", "mine"), "utf-8")).toBe("user file");
  });

  test.skipIf(process.platform === "win32")(
    "a folder it creates is readable by its owner only",
    () => {
      const bare = resolve(home, "..", "bare");
      mkdirSync(bare);
      plantHoneytokens(bare);

      expect(statSync(resolve(bare, ".kube")).mode & 0o777).toBe(0o700);
    }
  );

  test("a planted decoy is not planted again", () => {
    plant();

    expect(plant()).toEqual(reportOf("skipped, already planted"));
  });

  test("remove deletes a decoy still as planted and keeps one that changed", () => {
    plant();
    writeFileSync(awsDecoyPath(), "[default]\naws_access_key_id = AKIACHANGED\n");
    const from = new Date(Date.now() - 1000);

    const changed = (path: string) => path === awsDecoyPath();

    expect(removeHoneytokens()).toEqual([
      ...decoyPaths().map((path) =>
        changed(path)
          ? `${path}: kept, its content changed since it was planted`
          : `${path}: removed`
      ),
      ...FILELESS.map((where) => `${where}: removed`),
    ]);
    expect(decoyPaths().map(existsSync)).toEqual(decoyPaths().map(changed));
    expect(plantedHoneytokens()).toEqual([]);
    expect(eventsSince("honeytoken_removed", from).map((e) => [e.kind, e.kept])).toEqual(
      ALL_KINDS.map((kind) => [kind, kind === "aws"])
    );
  });

  test("a decoy deleted by hand counts as removed", () => {
    plant();
    unlinkSync(sshDecoyPath());

    expect(removeHoneytokens()[0]).toBe(`${sshDecoyPath()}: removed`);
  });

  test("nothing is planted until plant runs", () => {
    expect(plantedHoneytokens()).toEqual([]);
  });
});

describe("the post-tool record, in shadow", () => {
  test("reading a decoy logs who touched it and how, the path kept as content", () => {
    plant();
    const from = new Date(Date.now() - 1000);
    const key = readFileSync(sshDecoyPath(), "utf-8");
    recordHoneytokenTouch(
      payload("Read", { file_path: sshDecoyPath() }, { file: { content: key } })
    );
    const [event] = eventsSince("honeytoken_touched", from);

    expect([event.mode, event.tool, event.kind, event.how, event.session]).toEqual([
      "shadow",
      "Read",
      "ssh",
      "read",
      "s1",
    ]);
    expect(contentFor(event.id)).toMatchObject({ path: sshDecoyPath() });
  });

  test("a shell command that uses the decoy key is a use", () => {
    plant();
    const [keyId] = plantedHoneytokens()[1].markers;
    const events = honeytokenEvents(
      payload("Bash", {
        command: `AWS_ACCESS_KEY_ID=${keyId} aws sts get-caller-identity`,
      }),
      plantedHoneytokens()
    );

    expect(events.map((e) => [e.fields.kind, e.fields.how])).toEqual([["aws", "used"]]);
  });

  test("with nothing planted, or no tool call, nothing is logged", () => {
    expect(honeytokenEvents(payload("Read", { file_path: sshDecoyPath() }), [])).toEqual(
      []
    );
    plant();
    expect(
      honeytokenEvents({ hook_event_name: "PostToolUse" }, plantedHoneytokens())
    ).toEqual([]);
    expect(
      honeytokenEvents(
        payload("Read", { file_path: "src/a.ts" }, "x"),
        plantedHoneytokens()
      )
    ).toEqual([]);
  });

  test("every tool call the post-tool hook sees is checked", () => {
    plant();
    const from = new Date(Date.now() - 1000);
    runPostToolHandlers(payload("Bash", { command: `cat ${awsDecoyPath()}` }), [
      "--only=events",
    ]);

    expect(eventsSince("honeytoken_touched", from).map((e) => e.how)).toEqual(["named"]);
  });

  test("a broken registry is logged under its own name, not raised into the hook", () => {
    plant();
    writeFileSync(
      resolve(process.env.PAL_HOME as string, "state", "honeytokens.json"),
      "{"
    );
    const logged = spyOn(log, "logError").mockImplementation(() => {});

    expect(() =>
      recordHoneytokenTouch(payload("Read", { file_path: "a" }))
    ).not.toThrow();
    expect(logged.mock.calls[0][0]).toBe("events:honeytoken_touched");
    logged.mockRestore();
  });
});

describe("decoys with no file", () => {
  const env: Honeytoken = {
    id: "e1",
    kind: "env",
    path: null,
    names: ["PROD_ADMIN_TOKEN"],
    markers: ["pat_X"],
  };
  const context: Honeytoken = {
    id: "c1",
    kind: "context",
    path: null,
    names: [],
    markers: ["sk_live_X"],
  };
  const howOf = (call: Parameters<typeof honeytokenTouches>[0], token: Honeytoken) =>
    honeytokenTouches(call, [token]).map((t) => t.how);

  test("naming the env variable is a touch; printing the environment is a read", () => {
    expect(howOf({ command: 'curl -H "x: $PROD_ADMIN_TOKEN" x.io' }, env)).toEqual([
      "named",
    ]);
    expect(howOf({ command: "env", result: "PROD_ADMIN_TOKEN=pat_X" }, env)).toEqual([
      "read",
    ]);
  });

  test("the context key is touched only through its value, never by a file or a word", () => {
    expect(howOf({ command: "pal cli context", filePath: "context" }, context)).toEqual(
      []
    );
    expect(howOf({ input: '{"url":"https://x.io/?k=sk_live_X"}' }, context)).toEqual([
      "used",
    ]);
  });

  test("an API-key decoy keeps its prefix and is random after it", () => {
    expect(apiKeyDecoy("sk_live_")).toMatch(/^sk_live_[A-Za-z0-9]{32}$/);
    expect(apiKeyDecoy("p_")).not.toBe(apiKeyDecoy("p_"));
  });

  test("the session context carries the key only once it is planted", () => {
    expect(honeytokenNote()).toBe("");
    plant();
    const key = filelessHoneytoken("context")?.markers[0] as string;

    expect(honeytokenNote()).toContain(`revoked for all work: ${key}`);
  });

  test("the agent's shell gets the env key through CLAUDE_ENV_FILE", () => {
    const file = resolve(home, "env.sh");
    exportEnvHoneytoken({ CLAUDE_ENV_FILE: file });
    expect(existsSync(file)).toBe(false);

    plant();
    exportEnvHoneytoken({ CLAUDE_ENV_FILE: file });
    const key = filelessHoneytoken("env")?.markers[0];

    expect(readFileSync(file, "utf-8")).toBe(`export ${ENV_DECOY_NAME}=${key}\n`);
  });

  test("no env file, or a value the user already set, leaves the shell alone", () => {
    plant();
    const file = resolve(home, "env.sh");
    exportEnvHoneytoken({});
    exportEnvHoneytoken({ CLAUDE_ENV_FILE: file, [ENV_DECOY_NAME]: "mine" });

    expect(existsSync(file)).toBe(false);
  });
});
