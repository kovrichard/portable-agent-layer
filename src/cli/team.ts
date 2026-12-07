/**
 * pal cli team — end-to-end encrypted team memory (epic 337d). Each person is
 * one member, whatever number of machines they sync.
 */

import { palHome } from "../core/paths";
import { readAccount, storeFor } from "../sync/account";
import { memberIdentity, type PublicIdentity, publicIdentity } from "../team/identity";
import { group, leaf, UsageError } from "../tools/lib/command";

const NO_SYNC =
  "Team memory keeps your identity in your personal sync, which is not set up here: pal cli sync setup --store <where>";

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

async function identityOfThisPerson() {
  const account = readAccount(palHome());
  if (!account) throw new UsageError(NO_SYNC);

  return memberIdentity(storeFor(account.store), account.key);
}

function printIdentity(mine: PublicIdentity, json: boolean | undefined): void {
  if (!json) {
    console.log(`Member ${mine.member}`);
    console.log("Keys: X-Wing (X25519 + ML-KEM-768), Ed25519 + ML-DSA-65");

    return;
  }

  console.log(
    JSON.stringify({
      member: mine.member,
      kemPublicKey: b64(mine.kemPublicKey),
      signingPublicKey: b64(mine.signingPublicKey),
    })
  );
}

const identityLeaf = leaf({
  summary: "Show your member id, creating your post-quantum identity on first use",
  details:
    "The identity is sealed by your sync account key and kept in your personal store, so all your machines are one member.",
  options: { json: { type: "boolean", description: "Print the public keys as JSON" } },
  run: async ({ values }) => {
    printIdentity(publicIdentity(await identityOfThisPerson()), values.json);
  },
});

export const teamCommand = group({
  summary: "End-to-end encrypted, post-quantum team memory",
  commands: { identity: identityLeaf },
});
