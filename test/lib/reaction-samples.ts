import { keepSample } from "../../src/opinions/interaction-samples";

/** Enough unaudited samples for the one due reminder there is, the reaction rules audit. */
export function makeReactionAuditDue(): void {
  for (let i = 0; i < 40; i++)
    keepSample({
      ts: new Date(Date.UTC(2026, 8, 10, 10, 0, i)).toISOString(),
      session: "s1",
      reaction: "follow-up",
      text: `msg ${i}`,
      replyEnd: "Should I push?",
    });
}
