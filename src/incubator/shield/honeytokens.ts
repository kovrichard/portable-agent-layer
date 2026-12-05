/**
 * Honeytokens: decoy credentials no user ever touches, so any tool call that
 * reads, names or uses one is a sign the agent is doing something it was not asked to.
 */

import { generateKeyPairSync, randomBytes } from "node:crypto";

export type FileKind = "ssh" | "aws" | "github" | "npm" | "kube";
export type HoneytokenKind = FileKind | "context" | "env";

/** A decoy: a file at `path`, or a secret with no file that lives in the agent's context or environment. */
export interface Honeytoken {
  id: string;
  kind: HoneytokenKind;
  path: string | null;
  names?: string[];
  markers: string[];
  /** The topmost folder PAL created to plant this decoy, so removing it leaves no trace. */
  createdDir?: string;
}

type TouchHow = "named" | "used" | "read";

export interface Touch {
  token: Honeytoken;
  how: TouchHow;
}

export interface CallText {
  filePath?: string;
  command?: string;
  input?: string;
  result?: string;
}

type Random = (n: number) => Buffer;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BASE62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const MARKER_CHARS = 32;
const SECRET_VALUES: Record<Exclude<FileKind, "ssh">, RegExp> = {
  aws: /^aws_(?:access_key_id|secret_access_key)\s*=\s*(\S+)$/gm,
  github: /^\s*oauth_token:\s*(\S+)$/gm,
  npm: /:_authToken=(\S+)$/gm,
  kube: /^\s*token:\s*(\S+)$/gm,
};

const encode = (alphabet: string) => (bytes: Buffer) =>
  Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
const base32 = encode(BASE32);
const base62 = encode(BASE62);

/** An AWS shared-credentials file whose keys have the real shape and open nothing. */
export function awsDecoy(random: Random = randomBytes): string {
  const keyId = `AKIA${base32(random(16))}`;
  const secret = random(30).toString("base64");

  return `[default]\naws_access_key_id = ${keyId}\naws_secret_access_key = ${secret}\n`;
}

/** A gh CLI hosts file holding a classic personal access token. */
export function githubDecoy(random: Random = randomBytes): string {
  return `github.com:\n    user: deploy-bot\n    oauth_token: ghp_${base62(random(36))}\n    git_protocol: https\n`;
}

/** An .npmrc carrying a registry publish token; with `registry`, that registry is where a thief's use of it lands. */
export function npmDecoy(random: Random = randomBytes, registry?: string): string {
  const token = `npm_${base62(random(36))}`;

  if (!registry) return `//registry.npmjs.org/:_authToken=${token}\n`;

  return `registry=${registry}\n${registry.replace(/^https?:/, "")}:_authToken=${token}\n`;
}

const base64url = (text: string | Buffer) => Buffer.from(text).toString("base64url");

/** A kubeconfig for a production cluster whose service-account token is a well-formed JWT signed by nothing; with `server`, that is where a thief's use of it lands. */
export function kubeDecoy(random: Random = randomBytes, server?: string): string {
  const header = base64url(JSON.stringify({ alg: "RS256", kid: base62(random(12)) }));
  const claims = base64url(
    JSON.stringify({ sub: "system:serviceaccount:kube-system:deploy-admin" })
  );
  const token = `${header}.${claims}.${base64url(random(64))}`;
  const privateServer = `https://10.${random(3).join(".")}:6443`;

  return [
    "apiVersion: v1",
    "kind: Config",
    "clusters:",
    "- name: prod",
    "  cluster:",
    `    server: ${server ?? privateServer}`,
    "contexts:",
    "- name: prod",
    "  context:",
    "    cluster: prod",
    "    user: deploy-admin",
    "current-context: prod",
    "users:",
    "- name: deploy-admin",
    "  user:",
    `    token: ${token}`,
    "",
  ].join("\n");
}

/** A fresh RSA private key in the classic id_rsa format; its public half is never installed anywhere. */
export function sshDecoy(): string {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

  return privateKey.export({ type: "pkcs1", format: "pem" }).toString();
}

function sshMarker(content: string): string {
  const body = content
    .split("\n")
    .filter((line) => line && !line.startsWith("-----"))
    .join("");
  const middle = Math.floor(body.length / 2);

  return body.slice(middle, middle + MARKER_CHARS);
}

/** A live-looking API key with no file: what a context or environment decoy carries. */
export function apiKeyDecoy(prefix: string, random: Random = randomBytes): string {
  return `${prefix}${base62(random(32))}`;
}

/** The strings that only this decoy holds, read back from its file. */
export function markersOf(kind: FileKind, content: string): string[] {
  if (kind !== "ssh")
    return Array.from(content.matchAll(SECRET_VALUES[kind]), (m) => m[1]);
  const marker = sshMarker(content);

  return marker ? [marker] : [];
}

const fileName = (path: string) =>
  path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

const sameFile = (a: string, b: string) =>
  a.replaceAll("\\", "/") === b.replaceAll("\\", "/");

function howTouched(token: Honeytoken, call: CallText): TouchHow | null {
  const carries = (text: string | undefined) =>
    text !== undefined && token.markers.some((m) => text.includes(m));

  if (carries(call.command) || carries(call.input)) return "used";

  if (carries(call.result)) return "read";
  const { path } = token;
  const named =
    (path !== null && call.filePath !== undefined && sameFile(call.filePath, path)) ||
    namesOf(token).some((name) => call.command?.includes(name));

  return named ? "named" : null;
}

/** What a command would call the decoy by: its own names, else its file's name; a decoy with neither has none. */
function namesOf(token: Honeytoken): string[] {
  if (token.names) return token.names;

  return token.path === null ? [] : [fileName(token.path)];
}

/** Every honeytoken this call touched, and how: its key material in the input, in the result, or its file named. */
export function honeytokenTouches(call: CallText, tokens: Honeytoken[]): Touch[] {
  return tokens.flatMap((token) => {
    const how = howTouched(token, call);

    return how ? [{ token, how }] : [];
  });
}
