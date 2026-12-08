/**
 * The team a person is in, carried by their personal sync so their other
 * machines can join it alone: the team id, its name and its store, sealed by
 * the account key. It holds no keys and no log head; each machine verifies the
 * log itself.
 */

import { readAccount, storeFor } from "../sync/account";
import { SyncCryptoError, unwrapDataKey, wrapDataKey } from "../sync/crypto";
import type { KnownTeam } from "./config";

const OBJECT = "team/membership";
const SEAL_ID = "team-membership/v1";

/** Records the team in the personal store; a machine without a personal sync keeps nothing. */
export async function saveKnownTeam(home: string, known: KnownTeam): Promise<void> {
  const account = readAccount(home);
  if (!account) return;
  const plain = new TextEncoder().encode(JSON.stringify({ version: 1, ...known }));
  await storeFor(account.store).put(
    OBJECT,
    await wrapDataKey(account.key, plain, SEAL_ID)
  );
}

export async function readKnownTeam(home: string): Promise<KnownTeam | null> {
  const account = readAccount(home);
  if (!account) return null;
  const sealed = await storeFor(account.store).get(OBJECT);
  if (!sealed) return null;
  const plain = await unwrapDataKey(account.key, sealed, SEAL_ID);

  try {
    const { team, name, store } = JSON.parse(
      new TextDecoder().decode(plain)
    ) as KnownTeam;

    return { team, name, store };
  } catch {
    throw new SyncCryptoError("tampered");
  }
}
