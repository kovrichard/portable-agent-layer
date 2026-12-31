/**
 * The live trial's ratings: the user marks each piece of advice useful or
 * noise, and each mark is an advisor_rating event pointing at its advisor_call.
 */

import { appendEvent } from "../bronze/events";
import { adviceTexts, advisorEvents } from "../silver/advisor";

export const VERDICTS = ["useful", "noise"] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface GivenAdvice {
  id: string;
  ts: string;
  session: string | null;
  advice: string;
}

// 2026-12-19: the advisor shipped in 0.122.0-canary.6; no advisor event is older
const ADVISOR_SHIPPED = new Date("2026-12-01T00:00:00Z");

/** Every answered advice the user has not rated yet, oldest first. */
export function unratedAdvice(): GivenAdvice[] {
  const events = advisorEvents(ADVISOR_SHIPPED);
  const rated = new Set(
    events.filter((e) => e.type === "advisor_rating").map((e) => String(e.adviceId))
  );
  const calls = events.filter(
    (e) => e.type === "advisor_call" && Number(e.adviceChars) > 0 && !rated.has(e.id)
  );
  const texts = adviceTexts(ADVISOR_SHIPPED);

  return calls.map((call) => ({
    id: call.id,
    ts: call.ts,
    session: call.session,
    advice: texts.get(call.id) ?? "",
  }));
}

export function isVerdict(value: string | undefined): value is Verdict {
  return (VERDICTS as readonly string[]).includes(value ?? "");
}

/** Records the user's verdict on one advice, found by its id or a unique id prefix. */
export function rateAdvice(idOrPrefix: string, verdict: Verdict): GivenAdvice {
  const matches = unratedAdvice().filter((a) => a.id.startsWith(idOrPrefix));
  if (matches.length !== 1)
    throw new Error(
      matches.length === 0
        ? `No unrated advice has the id ${idOrPrefix}.`
        : `${idOrPrefix} matches ${matches.length} advice ids; give more of it.`
    );
  const [advice] = matches;
  appendEvent(
    "advisor_rating",
    { adviceId: advice.id, verdict },
    { session: advice.session }
  );

  return advice;
}
