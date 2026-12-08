import type { Identity } from "../../src/team/identity";
import { memberId } from "../../src/team/log-rules";
import { kemKeyPair, signingKeyPair } from "../../src/team/pq";

/** Fresh identities without a personal store, two key pairs each. */
export function testIdentities(count: number): Identity[] {
  return Array.from({ length: count }, () => {
    const signing = signingKeyPair();

    return { member: memberId(signing.publicKey), kem: kemKeyPair(), signing };
  });
}
