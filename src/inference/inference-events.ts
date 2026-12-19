/**
 * One event per inference PAL makes for itself: who asked, which route and
 * model answered, how long it took and how it ended.
 */

import { USAGE_FIELDS } from "../bronze/event-fields";
import { appendEvent, logQuietly } from "../bronze/events";
import type { InferenceUsage } from "./inference-usage";

interface InferenceCall {
  caller?: string;
  sessionId?: string;
  tier?: string;
  web?: boolean;
}

interface InferenceOutcome {
  success: boolean;
  output?: string;
  error?: string;
  noReply?: true;
  usage?: InferenceUsage;
}

function knownOrNull(usage: InferenceUsage = {}) {
  return Object.fromEntries(USAGE_FIELDS.map((field) => [field, usage[field] ?? null]));
}

export const SCHEMA_MISMATCH = "the reply does not match the schema";
const NO_ROUTE = ["none", "disabled"];

function failureOf(outcome: InferenceOutcome, route: string): string | null {
  if (outcome.success) return null;

  if (NO_ROUTE.includes(route)) return "unavailable";

  if (outcome.error?.startsWith(SCHEMA_MISMATCH)) return "schema";

  if (outcome.output) return "unparsable";

  return outcome.error && !outcome.noReply ? "error" : "no-reply";
}

export function logInferenceCall(
  call: InferenceCall,
  planned: { route: string; model: string | null },
  outcome: InferenceOutcome,
  latencyMs: number
): void {
  logQuietly("inference_call", () =>
    appendEvent(
      "inference_call",
      {
        caller: call.caller ?? "anonymous",
        route: planned.route,
        model: planned.model,
        tier: call.tier ?? "small",
        web: Boolean(call.web),
        latencyMs: Math.round(latencyMs),
        failure: failureOf(outcome, planned.route),
        ...knownOrNull(outcome.usage),
      },
      { session: call.sessionId ?? null }
    )
  );
}
