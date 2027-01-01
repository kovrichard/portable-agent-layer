import { pinnedAdvisorModel } from "./advisor-model";
import type { InferenceUsage } from "./inference-usage";
import { type FixedModelRoute, type InferenceTier, inferenceModel } from "./models";

export interface InferenceOptions {
  system?: string;
  user: string;
  /** Model size; the active route maps it to that provider's model. Default "small". */
  tier?: InferenceTier;
  maxTokens?: number;
  timeout?: number;
  /** JSON schema the reply must match; a reply that doesn't fails with the reason */
  jsonSchema?: Record<string, unknown>;
  /** Opaque label identifying the calling handler — appears in debug logs as caller=X */
  caller?: string;
  /** Session ID the call is associated with — appears in debug logs as sessionId=X */
  sessionId?: string;
  /** Let the model search and read the web, and nothing else; a route that can't fails */
  web?: boolean;
  /** Folder the model runs in and may read, changing nothing; a route that can't fails */
  readDir?: string;
}

export interface InferenceResult {
  success: boolean;
  output?: string;
  /** Why the call failed, in one line a person can act on. */
  error?: string;
  /** What debug.log needs beyond `error` to diagnose it: argv, raw output. */
  detail?: string;
  /** The agent gave no answer at all: a timeout or empty output. */
  noReply?: true;
  usage?: InferenceUsage;
  /** The model the route ran on, when PAL picked it. */
  model?: string;
}

export function modelFor(route: FixedModelRoute, opts: InferenceOptions): string {
  return (
    pinnedAdvisorModel(route, opts.caller) ??
    inferenceModel(route, opts.tier, opts.caller)
  );
}
