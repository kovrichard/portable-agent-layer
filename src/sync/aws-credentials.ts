/**
 * The AWS credentials an S3 store signs with, read where the AWS tools keep
 * them, each time the store opens. PAL never copies them into its own files.
 * Bun's S3 client reads only the environment, so the shared files are read here.
 */

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";

export interface AwsCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  region?: string;
}

type Env = Record<string, string | undefined>;

/** Where the AWS tools look: the environment's overrides, else the home's `.aws`. */
interface Lookup {
  env: Env;
  home: string;
}
type Ini = Record<string, Record<string, string>>;

export class AwsCredentialsError extends Error {}

export function parseIni(text: string): Ini {
  const sections: Ini = {};
  let current: Record<string, string> | undefined;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const header = /^\[\s*(.+?)\s*\]$/.exec(line);

    if (header?.[1]) {
      current = sections[header[1]] ??= {};
    } else if (current && line.includes("=") && !/^[#;]/.test(line)) {
      const at = line.indexOf("=");
      current[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }

  return sections;
}

function readIni(path: string): Ini {
  return existsSync(path) ? parseIni(readFileSync(path, "utf-8")) : {};
}

const awsFile = ({ env, home }: Lookup, variable: string, name: string) =>
  env[variable] ?? resolve(home, ".aws", name);

function profileSettings(lookup: Lookup, profile: string): Record<string, string> {
  const config = readIni(awsFile(lookup, "AWS_CONFIG_FILE", "config"));
  const configSection = profile === "default" ? "default" : `profile ${profile}`;
  const credentials = readIni(
    awsFile(lookup, "AWS_SHARED_CREDENTIALS_FILE", "credentials")
  );

  return { ...config[configSection], ...credentials[profile] };
}

function fromProfile(lookup: Lookup, profile: string): AwsCredentials {
  const settings = profileSettings(lookup, profile);
  const accessKeyId = settings.aws_access_key_id;
  const secretAccessKey = settings.aws_secret_access_key;
  if (!accessKeyId || !secretAccessKey)
    throw new AwsCredentialsError(
      `the AWS profile "${profile}" has no access key: add it to ~/.aws/credentials`
    );

  return {
    accessKeyId,
    secretAccessKey,
    sessionToken: settings.aws_session_token,
    region: settings.region ?? lookup.env.AWS_REGION,
  };
}

function fromEnvironment(env: Env): AwsCredentials | null {
  if (!env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) return null;

  return {
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    sessionToken: env.AWS_SESSION_TOKEN,
    region: env.AWS_REGION,
  };
}

/** A named profile wins; without one, the environment, then AWS_PROFILE or "default". */
/** `text` with section `[name]` replaced by `lines`, every other line kept as it was. */
function withSection(text: string, name: string, lines: string[]): string {
  const kept: string[] = [];
  let inside = false;

  for (const line of text.split("\n")) {
    const header = /^\[(.+)\]$/.exec(line.trim());
    if (header) inside = header[1].trim() === name;

    if (!inside) kept.push(line);
  }

  const body = kept.join("\n").trimEnd();
  const before = body ? `${body}\n\n` : "";

  return `${before}[${name}]\n${lines.join("\n")}\n`;
}

function writeSection(path: string, name: string, lines: string[]): void {
  const text = existsSync(path) ? readFileSync(path, "utf-8") : "";
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, withSection(text, name, lines), { mode: 0o600 });
  chmodSync(path, 0o600);
}

/**
 * Saves keys as a named profile where the AWS tools read them, so PAL keeps only
 * the profile's name. The keys are written there and nowhere else.
 */
export function saveAwsProfile(
  profile: string,
  keys: { accessKeyId: string; secretAccessKey: string; region?: string },
  env: Env = process.env,
  home: string = homedir()
): void {
  const lookup = { env, home };
  writeSection(awsFile(lookup, "AWS_SHARED_CREDENTIALS_FILE", "credentials"), profile, [
    `aws_access_key_id = ${keys.accessKeyId}`,
    `aws_secret_access_key = ${keys.secretAccessKey}`,
  ]);

  if (keys.region)
    writeSection(
      awsFile(lookup, "AWS_CONFIG_FILE", "config"),
      profile === "default" ? "default" : `profile ${profile}`,
      [`region = ${keys.region}`]
    );
}

export function awsCredentials(
  profile: string | undefined,
  env: Env = process.env,
  home: string = homedir()
): AwsCredentials {
  const lookup = { env, home };

  if (profile) return fromProfile(lookup, profile);

  return fromEnvironment(env) ?? fromProfile(lookup, env.AWS_PROFILE ?? "default");
}
