/**
 * pal cli sync — end-to-end encrypted sync of this machine's memory with the
 * user's other machines, through a store that never sees a key or a path.
 */

import { writeFileSync } from "node:fs";
import { palHome, toPath } from "../core/paths";
import { syncsSince } from "../silver/syncs";
import {
  AccountError,
  datedLocation,
  joinAccount,
  readAccount,
  rotateAccount,
  type StoreConfig,
  setupAccount,
  storeConfigOf,
  storeWhere,
} from "../sync/account";
import type { SyncResult } from "../sync/context";
import { ensureS3Credentials, NeedsTerminalError } from "../sync/credential-setup";
import {
  formatRecoveryKey,
  parseRecoveryKey,
  RecoveryKeyError,
} from "../sync/recovery-key";
import { runSync, type SyncRun } from "../sync/run";
import { S3StoreError } from "../sync/s3-store";
import { uploadSize } from "../sync/scope";
import { quarantineCount } from "../sync/status";
import type { PhaseRunner, SyncPhase } from "../sync/sync";
import { finishJoinLine } from "../team/awaiting";
import { carryIdentity } from "../team/identity";
import { joinFromPersonalSync } from "../team/membership";
import { group, type Leaf, leaf, UsageError } from "../tools/lib/command";
import { askLine, terminalAsker } from "./ask-line";
import { syncTeamHere } from "./team";
import { LiveRail } from "./ui/live";
import { createStyle } from "./ui/style";

export interface SyncDeps {
  home: () => string;
  readRecoveryKey: () => Promise<string>;
  /** A question answered at the terminal; only rotate asks. */
  ask?: (question: string) => Promise<string>;
  isTerminal?: () => boolean;
  sync: (home: string, phase?: PhaseRunner) => Promise<SyncRun>;
}

/** A machine new to this person joins their team from the personal sync; a failure never fails the sync. */
async function joinSyncedTeam(home: string): Promise<void> {
  try {
    const synced = await joinFromPersonalSync(home);
    if (!synced) return;

    if ("needsKeys" in synced) {
      console.log(finishJoinLine(synced.needsKeys));

      return;
    }

    console.log(`Joined team ${synced.joined.state.name} from your personal sync`);
    await syncTeamHere();
  } catch (err) {
    console.log(
      `Could not join your team from the personal sync: ${(err as Error).message}`
    );
  }
}

async function syncThenJoinTeam(deps: SyncDeps, phase?: PhaseRunner): Promise<number> {
  const run = await deps.sync(deps.home(), phase);
  const code = printRun(run);

  if (run.outcome === "synced") await joinSyncedTeam(deps.home());

  return code;
}

const PHASE_LINES: Record<SyncPhase, [string, (moved: number) => string]> = {
  "upload-logs": ["Upload logs", (n) => `${n} file(s) with new lines`],
  "take-in-logs": ["Take in logs", (n) => `${n} line(s) from other machines`],
  "take-in-files": ["Take in files", (n) => `${n} file(s) written`],
  "upload-files": ["Upload files", (n) => `${n} changed file(s)`],
};

/** Each phase of a hand-run sync as one line of the install's live rail. */
export function railPhases(rail: LiveRail): PhaseRunner {
  return async (phase, work) => {
    const [name, detail] = PHASE_LINES[phase];
    await rail.step(name, "working", async () => ({ detail: [detail(await work())] }));
  };
}

const NOT_SET_UP =
  "Sync is not set up on this machine: pal cli sync setup --store <where>";

const STORE_OPTION = {
  type: "string",
  value: "<where>",
  description:
    "Where both machines sync through: a folder they can both reach, or s3://<bucket>/<prefix>?profile=<aws profile>",
} as const;

/** The store, with keys asked for in a terminal when an S3 store has none yet. */
function storeOf(where: string | undefined): Promise<StoreConfig> {
  if (!where)
    throw new UsageError(
      "Pass --store <where>: a folder both machines can reach (a NAS mount, a synced folder), or s3://<bucket>/<prefix>?profile=<aws profile>"
    );

  return ensureS3Credentials(storeConfigOf(where, toPath), terminalAsker());
}

function kitText(recoveryKey: string, store: StoreConfig): string {
  const groups = recoveryKey.split("-");

  return [
    "PAL sync recovery key",
    "",
    `  ${groups.slice(0, 7).join("-")}`,
    `  ${groups.slice(7).join("-")}`,
    "",
    "It is the only way to add another machine, or to get your synced memory back",
    "if you lose every machine. Nobody can reset it, PAL included.",
    "",
    `Store: ${storeWhere(store)}`,
    `Add a machine: pal cli sync join --store "${storeWhere(store)}"`,
    store.kind === "dir"
      ? "(on that machine, the path where it reaches the same folder)"
      : "(on that machine, with its own AWS key under the same profile name)",
  ].join("\n");
}

const storeLabel = (store: StoreConfig) =>
  `${store.kind === "dir" ? "folder" : "S3"} ${storeWhere(store)}`;

async function failsAsUsage<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (
      err instanceof AccountError ||
      err instanceof S3StoreError ||
      err instanceof RecoveryKeyError ||
      err instanceof NeedsTerminalError
    )
      throw new UsageError(err.message);
    throw err;
  }
}

function setupLeaf(deps: SyncDeps): Leaf {
  return leaf({
    summary: "Create the sync account on this machine and print its recovery key",
    options: {
      store: STORE_OPTION,
      kit: {
        type: "string",
        value: "<file>",
        description: "Also write the recovery key as a page to print",
      },
    },
    run: async ({ values }) => {
      const store = await failsAsUsage(async () => storeOf(values.store));
      const key = await failsAsUsage(() => setupAccount(deps.home(), store));
      const text = kitText(formatRecoveryKey(key), store);
      console.log(`Sync is set up.\n\n${text}`);

      if (values.kit) {
        writeFileSync(toPath(values.kit), `${text}\n`, { mode: 0o600 });
        console.log(
          `\nWrote the page to ${toPath(values.kit)}. Print it, then delete the file.`
        );
      }
    },
  });
}

function joinLeaf(deps: SyncDeps): Leaf {
  return leaf({
    summary: "Join the sync account another machine set up, with its recovery key",
    options: { store: STORE_OPTION },
    run: async ({ values }) => {
      const store = await failsAsUsage(async () => storeOf(values.store));
      await failsAsUsage(async () =>
        joinAccount(deps.home(), store, parseRecoveryKey(await deps.readRecoveryKey()))
      );
      console.log("Joined. The first sync runs now; later ones run on their own.");

      return syncThenJoinTeam(deps);
    },
  });
}

const megabytes = (bytes: number) => (bytes / 1_048_576).toFixed(1);

function rotateLeaf(deps: SyncDeps): Leaf {
  return leaf({
    summary:
      "Move sync to a new account key in a fresh location and upload everything again",
    details:
      "For a lost or stolen machine: the old key keeps opening the old location and nothing written after. Nothing is deleted there. Without --store it goes next to the current location, named with today's date. Asks twice and runs only in a terminal; afterwards every other machine joins the new location with the new recovery key.",
    options: { store: STORE_OPTION },
    run: async ({ values }) => {
      const ask = deps.ask ?? askLine;

      if (!deps.isTerminal?.())
        throw new UsageError("Rotating the account key asks twice; run it in a terminal");
      const current = readAccount(deps.home());
      if (!current)
        throw new UsageError("Sync is not set up on this machine: pal cli sync setup");
      const store = values.store
        ? await failsAsUsage(async () => storeOf(values.store))
        : await failsAsUsage(() => datedLocation(current.store));
      const where = storeWhere(store);
      const { files, bytes } = uploadSize(deps.home());
      console.log(
        `This uploads ${files} file(s), ${megabytes(bytes)} MB, to ${where} under a new key; time and bucket traffic grow with that size.`
      );
      const first = await ask("Rotate the sync account key? (y/N) ");
      if (!/^y(es)?$/i.test(first.trim())) return console.log("Kept the current key");

      const second = await ask(`Type the new location (${where}) to confirm: `);
      if (second.trim() !== where)
        return console.log("It did not match; kept the current key");

      const key = await failsAsUsage(() =>
        rotateAccount(deps.home(), store, carryIdentity)
      );
      console.log(
        `Rotated. Join every other machine with this:\n\n${kitText(formatRecoveryKey(key), store)}`
      );

      return syncThenJoinTeam(deps);
    },
  });
}

function described(result: SyncResult): string {
  const parts = [
    `${result.pushed} uploaded`,
    `${result.pulled} line(s) taken in`,
    `${result.written.length} file(s) written`,
  ];

  if (result.quarantined.length > 0)
    parts.push(
      `${result.quarantined.length} in quarantine: ${result.quarantined.join(", ")}`
    );

  if (result.refused.length > 0) parts.push(`refused: ${result.refused.join(", ")}`);

  return parts.join(", ");
}

function printRun(run: SyncRun): number {
  if (run.outcome === "not-set-up") {
    console.log(NOT_SET_UP);

    return 1;
  }

  if (run.outcome === "busy") {
    console.log("Another sync is running on this machine.");

    return 0;
  }

  console.log(`Synced: ${described(run.result)}`);

  return run.result.refused.length > 0 ? 1 : 0;
}

function runLeaf(deps: SyncDeps): Leaf {
  return leaf({
    summary: "Sync now",
    run: async () => {
      const rail = new LiveRail(createStyle());

      return syncThenJoinTeam(deps, railPhases(rail));
    },
  });
}

function statusLeaf(deps: SyncDeps): Leaf {
  return leaf({
    summary: "Which store this machine syncs through, the last sync and the quarantine",
    run: () => {
      const account = readAccount(deps.home());
      if (!account) return console.log(NOT_SET_UP);
      const last = syncsSince(new Date(Date.now() - 30 * 86_400_000)).at(-1);
      console.log(`Store: ${storeLabel(account.store)}`);
      console.log(`Last sync that changed anything: ${last?.ts ?? "none in 30 days"}`);
      console.log(`In quarantine: ${quarantineCount(deps.home())} file(s)`);
    },
  });
}

function recoveryKeyLeaf(deps: SyncDeps): Leaf {
  return leaf({
    summary: "Print this account's recovery key again",
    run: () => {
      const account = readAccount(deps.home());
      if (!account) return console.log(NOT_SET_UP);
      console.log(kitText(formatRecoveryKey(account.key), account.store));
    },
  });
}

const SYNC_DETAILS = `Examples:
  pal cli sync setup --store /mnt/nas/pal-sync
  pal cli sync join --store "s3://<bucket>/<prefix>?profile=<name>"

setup creates the account on the first machine and prints the recovery key. join adds another machine with that key, read from the prompt or stdin, never from an argument.

The store is a folder path or file:// URL, on each machine the path where it reaches the same folder (a NAS mount, a synced folder). For an S3 bucket it is "s3://<bucket>/<prefix>?profile=<name>", in quotes so zsh does not read the ? as a filename pattern; &endpoint=<url> points it at another S3-compatible service.

The S3 key is read from that AWS profile in ~/.aws, or without a profile from AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, then AWS_PROFILE or default. PAL never saves it. The key needs only s3:ListBucket on the bucket, and s3:GetObject and s3:PutObject under the prefix.

Once set up, sync also runs on its own at session start and end, and after a turn at most every 15 minutes. The store only ever holds encrypted blobs under opaque names; raw transcripts and this machine's state stay local.`;

export function syncCommandWith(deps: SyncDeps) {
  return group({
    summary: "End-to-end encrypted sync of your memory between your machines",
    details: SYNC_DETAILS,
    fallback: "run",
    commands: {
      run: runLeaf(deps),
      setup: setupLeaf(deps),
      join: joinLeaf(deps),
      status: statusLeaf(deps),
      "recovery-key": recoveryKeyLeaf(deps),
      rotate: rotateLeaf(deps),
    },
  });
}

export const syncCommand = syncCommandWith({
  home: () => palHome(),
  readRecoveryKey: () => askLine("Recovery key: "),
  ask: askLine,
  isTerminal: () => Boolean(process.stdin.isTTY),
  sync: runSync,
});
