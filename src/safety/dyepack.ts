/**
 * The dyepack connection: decoys whose server address points at a dyepack
 * Worker, so a stolen one calls home when a thief uses it. The client token
 * stays in a private state file, never in bronze or settings.
 */

import { existsSync, readFileSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { appendEvent } from "../bronze/events";
import { paths } from "../core/paths";
import { kubeDecoy, npmDecoy } from "../incubator/shield";
import {
  type DecoyContent,
  plainDecoy,
  plantableKinds,
  replaceDecoys,
} from "./honeytokens";

// 2026-12-05: the hosted dyepack API, free for PAL users; self-hosters pass --host (https://github.com/konvert7/dyepack)
export const DEFAULT_DYEPACK_HOST = "dyepack.konvert7.com";
// 2026-12-05: connect is run by hand, so a slow API should fail fast rather than hang the terminal
const REQUEST_TIMEOUT_MS = 10_000;

const CALLING_HOME = ["kube", "npm"] as const;
type CallingHome = (typeof CALLING_HOME)[number];

export interface Connection {
  host: string;
  tenantId: string;
  clientToken: string;
}

interface Canary {
  canaryId: string;
  url: string;
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const connectionFile = () => resolve(paths.state(), "dyepack.json");

export function dyepackConnection(): Connection | null {
  const file = connectionFile();
  if (!existsSync(file)) return null;

  try {
    return JSON.parse(readFileSync(file, "utf-8")) as Connection;
  } catch (err) {
    throw new Error(`The dyepack connection at ${file} is unreadable: ${err}`);
  }
}

export async function call<T>(
  fetcher: Fetch,
  url: string,
  init: RequestInit
): Promise<T> {
  const response = await fetcher(url, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);

  return (await response.json()) as T;
}

const enroll = (fetcher: Fetch, host: string) =>
  call<Omit<Connection, "host">>(fetcher, `https://${host}/v1/enroll`, {
    method: "POST",
  });

const issueCanary = (fetcher: Fetch, connection: Connection, kind: CallingHome) =>
  call<Canary>(fetcher, `https://${connection.host}/v1/tokens`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${connection.clientToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ kind }),
  });

function callingHomeDecoy(
  kind: CallingHome,
  canary: Canary,
  session?: string
): DecoyContent {
  const make =
    kind === "kube"
      ? () => kubeDecoy(undefined, canary.url)
      : () => npmDecoy(undefined, canary.url);

  return { make, canaryId: canary.canaryId, session };
}

async function callingHomeDecoys(
  fetcher: Fetch,
  connection: Connection,
  home: string,
  session?: string
): Promise<Partial<Record<CallingHome, DecoyContent>>> {
  const kinds = plantableKinds(CALLING_HOME, home);
  const canaries = await Promise.all(
    kinds.map((kind) => issueCanary(fetcher, connection, kind))
  );

  return Object.fromEntries(
    kinds.map((kind, i) => [kind, callingHomeDecoy(kind, canaries[i] as Canary, session)])
  );
}

/** Gives the calling-home decoys fresh canaries, so a later hit points at the session that was running when this one started. */
export async function rotateDyepack(
  session: string | undefined,
  fetcher: Fetch = fetch,
  home: string = homedir()
): Promise<string[]> {
  const connection = dyepackConnection();
  if (!connection) return ["Not connected."];

  return replaceDecoys(await callingHomeDecoys(fetcher, connection, home, session), home);
}

/** Enrolls with a dyepack host, keeps the client token private, and swaps the kube and npm decoys for ones that call home. */
export async function connectDyepack(
  host: string = DEFAULT_DYEPACK_HOST,
  fetcher: Fetch = fetch,
  home: string = homedir()
): Promise<string[]> {
  const connection = { host, ...(await enroll(fetcher, host)) };
  const decoys = await callingHomeDecoys(fetcher, connection, home);

  await writeFile(connectionFile(), `${JSON.stringify(connection, null, 2)}\n`, {
    mode: 0o600,
  });
  appendEvent("honeytoken_connected", { host });
  const notConnected = CALLING_HOME.filter((kind) => !(kind in decoys)).map(
    (kind) =>
      `${kind} decoy: not connected, a changed decoy or a file of yours is in its place`
  );

  return [`Connected to ${host}.`, ...replaceDecoys(decoys, home), ...notConnected];
}

/** Forgets the connection and puts plain decoys back, so nothing calls home any more. */
export function disconnectDyepack(home: string = homedir()): string[] {
  const connection = dyepackConnection();
  if (!connection) return ["Not connected."];

  rmSync(connectionFile(), { force: true });
  appendEvent("honeytoken_disconnected", { host: connection.host });
  const plain = Object.fromEntries(CALLING_HOME.map((kind) => [kind, plainDecoy(kind)]));

  return [`Disconnected from ${connection.host}.`, ...replaceDecoys(plain, home)];
}
