/**
 * Helps a person give an S3 store its keys, without the keys ever passing
 * through an agent: they are typed hidden, in a real terminal only, and land in
 * an AWS profile; PAL keeps the profile's name, never the keys.
 */

import { homedir } from "node:os";
import type { StoreConfig } from "./account";
import { AwsCredentialsError, awsCredentials, saveAwsProfile } from "./aws-credentials";

export interface Asker {
  /** True only when a person types into a terminal; an agent's shell is not one. */
  interactive: boolean;
  visible: (question: string) => Promise<string>;
  hidden: (question: string) => Promise<string>;
}

export class NeedsTerminalError extends Error {}

/** True when this machine can sign for the store: a folder, or S3 with keys found. */
export function canSign(
  store: StoreConfig,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir()
): boolean {
  return store.kind !== "s3" || hasKeys(store, env, home);
}

function hasKeys(
  store: Extract<StoreConfig, { kind: "s3" }>,
  env: NodeJS.ProcessEnv,
  home: string
) {
  try {
    awsCredentials(store.profile, env, home);

    return true;
  } catch (err) {
    if (err instanceof AwsCredentialsError) return false;
    throw err;
  }
}

/** The store as given when it can already sign; otherwise asks for keys, saves a profile, and names it. */
export async function ensureS3Credentials(
  store: StoreConfig,
  ask: Asker,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir()
): Promise<StoreConfig> {
  if (store.kind !== "s3" || canSign(store, env, home)) return store;

  const named = store.profile ? ` (AWS profile "${store.profile}")` : "";
  const place = `s3://${store.bucket}${named}`;

  if (!ask.interactive)
    throw new NeedsTerminalError(
      `No AWS keys for ${place} on this machine. Run the same command yourself in a terminal: PAL asks for the keys there, hidden, and never shows or keeps them`
    );

  const accessKeyId = (await ask.hidden(`AWS access key id for ${place}: `)).trim();
  const secretAccessKey = (await ask.hidden("AWS secret access key: ")).trim();
  if (!accessKeyId || !secretAccessKey)
    throw new NeedsTerminalError("No keys were entered, so nothing was saved");

  const region = (await ask.visible("Bucket region (us-east-1): ")).trim() || "us-east-1";
  const profile = store.profile ?? `pal-${store.bucket}`;
  saveAwsProfile(profile, { accessKeyId, secretAccessKey, region }, env, home);

  return { ...store, profile };
}
