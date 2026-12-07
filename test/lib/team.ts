import { type Identity, memberId } from "../../src/team/identity";
import { callCrypto } from "../../src/team/pq";
import { readLines, type TeamEvent, teamStreams } from "../../src/team/team-bronze";

/** Every team event the machine's bronze holds, oldest first: what a sync left on disk. */
export const teamEvents = (home: string, team: string): TeamEvent[] =>
  teamStreams(home, team)
    .flatMap((stream) => readLines(stream.file).map((line) => JSON.parse(line)))
    .sort((a, b) => a.ts.localeCompare(b.ts));

const bytes = (value: unknown) => new Uint8Array(Buffer.from(String(value), "base64"));

/** Fresh identities without a personal store, two key pairs each, in one spawn. */
export function testIdentities(count: number): Identity[] {
  const pairs = callCrypto(
    Array.from({ length: count }, () => [
      { op: "kem-keygen" },
      { op: "sig-keygen" },
    ]).flat()
  );

  return Array.from({ length: count }, (_, i) => {
    const [kem, signing] = [pairs[2 * i], pairs[2 * i + 1]];
    const signingKeys = { secretKey: bytes(signing.sk), publicKey: bytes(signing.pk) };

    return {
      member: memberId(signingKeys.publicKey),
      kem: { secretKey: bytes(kem.sk), publicKey: bytes(kem.pk) },
      signing: signingKeys,
    };
  });
}
