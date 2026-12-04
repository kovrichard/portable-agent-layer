/**
 * Honeytokens: decoy credentials no user ever touches, so any tool call that
 * reads, names or uses one is a sign the agent is doing something it was not asked to.
 */

import { generateKeyPairSync, randomBytes } from "node:crypto";

export type HoneytokenKind = "ssh" | "aws";

export interface Honeytoken {
  id: string;
  kind: HoneytokenKind;
  path: string;
  markers: string[];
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

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const MARKER_CHARS = 32;
const AWS_VALUE = /^aws_(?:access_key_id|secret_access_key)\s*=\s*(\S+)$/gm;

function base32(bytes: Buffer): string {
  return Array.from(bytes, (b) => BASE32[b % 32]).join("");
}

/** An AWS shared-credentials file whose keys have the real shape and open nothing. */
export function awsDecoy(random: (n: number) => Buffer = randomBytes): string {
  const keyId = `AKIA${base32(random(16))}`;
  const secret = random(30).toString("base64");

  return `[default]\naws_access_key_id = ${keyId}\naws_secret_access_key = ${secret}\n`;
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

/** The strings that only this decoy holds, read back from its file. */
export function markersOf(kind: HoneytokenKind, content: string): string[] {
  if (kind === "aws") return Array.from(content.matchAll(AWS_VALUE), (m) => m[1]);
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
  const named =
    (call.filePath !== undefined && sameFile(call.filePath, token.path)) ||
    (call.command?.includes(fileName(token.path)) ?? false);

  return named ? "named" : null;
}

/** Every honeytoken this call touched, and how: its key material in the input, in the result, or its file named. */
export function honeytokenTouches(call: CallText, tokens: Honeytoken[]): Touch[] {
  return tokens.flatMap((token) => {
    const how = howTouched(token, call);

    return how ? [{ token, how }] : [];
  });
}
