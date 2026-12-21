/**
 * Single source of truth for model IDs and pricing.
 */

import type { AgentType } from "../core/agent";

export const HAIKU_MODEL = "claude-haiku-4-5-20251001";
export const HAIKU_5_5_MODEL = "claude-haiku-5-5";
export const SONNET_MODEL = "claude-sonnet-5-6";
export const OPUS_MODEL = "claude-opus-5-6";
export const FABLE_MODEL = "claude-fable-5-2";

export const INFERENCE_TIERS = ["small", "medium", "large", "flagship"] as const;
export type InferenceTier = (typeof INFERENCE_TIERS)[number];
type ReasoningEffort = "low" | "medium" | "high";

export type FixedModelRoute =
  "claude-spawn" | "anthropic-api" | "codex-spawn" | "openai-api" | "antigravity-spawn";

type RouteModels = Record<"small" | "medium" | "large", string> & { flagship?: string };

const ANTHROPIC_MODELS: RouteModels = {
  small: HAIKU_MODEL,
  medium: SONNET_MODEL,
  large: OPUS_MODEL,
  flagship: FABLE_MODEL,
};
const OPENAI_MODELS: RouteModels = {
  small: "gpt-6-luna",
  medium: "gpt-6-sol",
  large: "gpt-6-sol",
  flagship: "gpt-6-astra",
};
const GEMINI_MODELS: RouteModels = {
  small: "gemini-3.8-flash-low",
  medium: "gemini-3.8-flash-medium",
  large: "gemini-3.8-flash-high",
};

const OPENAI_EFFORTS: Partial<Record<InferenceTier, ReasoningEffort>> = { large: "high" };
const INFERENCE_EFFORTS: Partial<
  Record<FixedModelRoute, Partial<Record<InferenceTier, ReasoningEffort>>>
> = {
  "codex-spawn": OPENAI_EFFORTS,
  "openai-api": OPENAI_EFFORTS,
};

/** An Antigravity subagent's `model:` takes only a tier name, never a model id. */
const SUBAGENT_FLAGSHIP: Partial<Record<FixedModelRoute, string>> = {
  "antigravity-spawn": "pro",
};

/**
 * opencode's models come from the user's own config (opencodeTierModel). Copilot and
 * Cursor are absent on purpose: which named models they accept depends on the user's
 * plan, and a free plan refuses every one but Auto.
 */
const INFERENCE_MODELS: Record<FixedModelRoute, RouteModels> = {
  "claude-spawn": ANTHROPIC_MODELS,
  "anthropic-api": ANTHROPIC_MODELS,
  "codex-spawn": OPENAI_MODELS,
  "openai-api": OPENAI_MODELS,
  "antigravity-spawn": GEMINI_MODELS,
};

export function isFixedModelRoute(route: string): route is FixedModelRoute {
  return Object.hasOwn(INFERENCE_MODELS, route);
}

/**
 * Callers on Haiku 5.5: those whose prompt passed its eval there, and every new
 * caller, whose eval is iterated on 5.5 until it passes. The rest stay on
 * HAIKU_MODEL until theirs is evaluated.
 */
const ANTHROPIC_ON_HAIKU_5_5 = new Set(["rule-drafter", "correction-kind"]);

function evaluatedModel(
  models: RouteModels,
  tier: InferenceTier,
  caller?: string
): string | undefined {
  const onAnthropicSmall = models === ANTHROPIC_MODELS && tier === "small";

  return onAnthropicSmall && caller && ANTHROPIC_ON_HAIKU_5_5.has(caller)
    ? HAIKU_5_5_MODEL
    : undefined;
}

export function inferenceModel(
  route: FixedModelRoute,
  tier: InferenceTier = "small",
  caller?: string
): string {
  const models = INFERENCE_MODELS[route];
  const model = evaluatedModel(models, tier, caller) ?? models[tier];
  if (!model) throw new Error(`${route} has no ${tier} model`);

  return model;
}

/** The reasoning effort a tier asks of a model it shares with another tier; undefined keeps the model's default. */
export function inferenceEffort(
  route: FixedModelRoute,
  tier: InferenceTier = "small"
): ReasoningEffort | undefined {
  return INFERENCE_EFFORTS[route]?.[tier];
}

const AGENT_SPAWN_ROUTE: Partial<Record<AgentType, FixedModelRoute>> = {
  claude: "claude-spawn",
  codex: "codex-spawn",
  antigravity: "antigravity-spawn",
};

/**
 * The model an agent's `skill-author` / `subagent-author` runs on, or undefined
 * when `create-skill` and `create-subagent` should author inline. A new provider
 * needs a flagship model on its route and a platform block in assets/agents/*-author.md.
 */
export function flagshipAuthorModel(agent: AgentType): string | undefined {
  const route = AGENT_SPAWN_ROUTE[agent];

  return route
    ? (SUBAGENT_FLAGSHIP[route] ?? INFERENCE_MODELS[route].flagship)
    : undefined;
}

export interface ModelPricing {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
}

export interface TokenUsage {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
}

interface SupersededRates {
  until: string;
  rates: ModelPricing;
}

/** A model's earlier rates, oldest first; a price change moves today's row here. */
export const PRICE_HISTORY: Record<string, SupersededRates[]> = {};

const withoutWritePremium = (
  input: number,
  cacheRead: number,
  output: number
): ModelPricing => ({
  input,
  output,
  cacheWrite5m: input,
  cacheWrite1h: input,
  cacheRead,
});

const withWritePremium = (
  input: number,
  cacheRead: number,
  output: number
): ModelPricing => ({
  input,
  output,
  cacheWrite5m: input * 1.25,
  cacheWrite1h: input * 1.25,
  cacheRead,
});

/**
 * Standard-tier rates from https://developers.openai.com/api/docs/pricing; prompts over
 * 272K tokens cost more, and PAL's never get there. GPT-6 and GPT-5.6 bill cache writes
 * at 1.25x input; older models publish no cache-write price, so writes bill as input.
 */
const OPENAI_PRICING: Record<string, ModelPricing> = {
  "gpt-6-astra": withWritePremium(10, 1, 50),
  "gpt-6.1-sol": withWritePremium(2, 0.1, 10),
  "gpt-6-sol": withWritePremium(2, 0.2, 10),
  "gpt-6-luna": withWritePremium(0.1, 0.01, 0.5),
  "gpt-5.6-sol": withWritePremium(4, 0.4, 20),
  "gpt-5.6-terra": withWritePremium(2, 0.2, 12),
  "gpt-5.6-luna": withWritePremium(0.2, 0.02, 1.2),
  "gpt-5.5": withoutWritePremium(5, 0.5, 30),
  "gpt-5.5-pro": withoutWritePremium(30, 30, 180),
  "gpt-5.4": withoutWritePremium(2.5, 0.25, 15),
  "gpt-5.4-pro": withoutWritePremium(30, 30, 180),
  "gpt-5.4-mini": withoutWritePremium(0.75, 0.075, 4.5),
  "gpt-5.4-nano": withoutWritePremium(0.2, 0.02, 1.25),
  "gpt-5.3-codex": withoutWritePremium(1.75, 0.175, 14),
};

/** Standard-tier serverless rates from https://docs.fireworks.ai/serverless/pricing */
const FIREWORKS_PRICING: Record<string, ModelPricing> = {
  "fireworks-ai/accounts/fireworks/models/kimi-k3": withoutWritePremium(3, 0.3, 15),
};

/** TypeSafe bills input tokens only and has no cache, from https://docs.typesafe.ai */
const TYPESAFE_PRICING: Record<string, ModelPricing> = {
  "jev-1.14.0": withoutWritePremium(0.042, 0.042, 0),
};

/** Pricing per million tokens (USD) in force today; Claude's from https://platform.claude.com/docs/en/about-claude/pricing */
export const MODEL_PRICING: Record<string, ModelPricing> = {
  ...OPENAI_PRICING,
  ...FIREWORKS_PRICING,
  ...TYPESAFE_PRICING,
  [HAIKU_MODEL]: {
    input: 1,
    output: 5,
    cacheWrite5m: 1.25,
    cacheWrite1h: 2,
    cacheRead: 0.1,
  },
  // Rates for prompts up to 100k tokens; longer prompts cost 5x, and PAL's never get there.
  [HAIKU_5_5_MODEL]: {
    input: 0.1,
    output: 0.5,
    cacheWrite5m: 0.125,
    cacheWrite1h: 0.2,
    cacheRead: 0.01,
  },
  [FABLE_MODEL]: {
    input: 8,
    output: 40,
    cacheWrite5m: 10,
    cacheWrite1h: 16,
    cacheRead: 0.2,
  },
  "claude-fable-5-1": {
    input: 10,
    output: 50,
    cacheWrite5m: 12.5,
    cacheWrite1h: 20,
    cacheRead: 0.25,
  },
  "claude-fable-5": {
    input: 10,
    output: 50,
    cacheWrite5m: 12.5,
    cacheWrite1h: 20,
    cacheRead: 1,
  },
  "claude-opus-5-6": {
    input: 4,
    output: 20,
    cacheWrite5m: 5,
    cacheWrite1h: 8,
    cacheRead: 0.2,
  },
  "claude-opus-5-5": {
    input: 4,
    output: 20,
    cacheWrite5m: 5,
    cacheWrite1h: 8,
    cacheRead: 0.2,
  },
  "claude-opus-5": {
    input: 5,
    output: 25,
    cacheWrite5m: 6.25,
    cacheWrite1h: 10,
    cacheRead: 0.5,
  },
  "claude-opus-4-8": {
    input: 5,
    output: 25,
    cacheWrite5m: 6.25,
    cacheWrite1h: 10,
    cacheRead: 0.5,
  },
  "claude-opus-4-7": {
    input: 5,
    output: 25,
    cacheWrite5m: 6.25,
    cacheWrite1h: 10,
    cacheRead: 0.5,
  },
  "claude-opus-4-6": {
    input: 5,
    output: 25,
    cacheWrite5m: 6.25,
    cacheWrite1h: 10,
    cacheRead: 0.5,
  },
  "claude-opus-4-5": {
    input: 5,
    output: 25,
    cacheWrite5m: 6.25,
    cacheWrite1h: 10,
    cacheRead: 0.5,
  },
  "claude-sonnet-5-6": {
    input: 2,
    output: 10,
    cacheWrite5m: 2.5,
    cacheWrite1h: 4,
    cacheRead: 0.1,
  },
  "claude-sonnet-5-5": {
    input: 2,
    output: 10,
    cacheWrite5m: 2.5,
    cacheWrite1h: 4,
    cacheRead: 0.1,
  },
  "claude-sonnet-5": {
    input: 2,
    output: 10,
    cacheWrite5m: 2.5,
    cacheWrite1h: 4,
    cacheRead: 0.2,
  },
  "claude-sonnet-4-6": {
    input: 3,
    output: 15,
    cacheWrite5m: 3.75,
    cacheWrite1h: 6,
    cacheRead: 0.3,
  },
  "claude-sonnet-4-5": {
    input: 3,
    output: 15,
    cacheWrite5m: 3.75,
    cacheWrite1h: 6,
    cacheRead: 0.3,
  },
};

function longestPrefixKey(model: string): string | null {
  let best: string | null = null;

  for (const key of Object.keys(MODEL_PRICING)) {
    if (model.startsWith(key) && (best === null || key.length > best.length)) best = key;
  }

  return best;
}

/**
 * Rates for a model ID. Transcripts carry variants of the same model — dated
 * (`claude-opus-5-20260115`) and context-tagged (`claude-opus-5[1m]`) — so an
 * exact miss falls back to the longest table key the ID starts with.
 */
export function pricingFor(model: string, at?: string): ModelPricing | null {
  const key = MODEL_PRICING[model] ? model : longestPrefixKey(model);

  return key ? ratesInForce(key, at) : null;
}

function ratesInForce(key: string, at: string | undefined): ModelPricing {
  const when = Date.parse(at ?? "");
  const superseded = PRICE_HISTORY[key]?.find((s) => when < Date.parse(s.until));

  return superseded?.rates ?? MODEL_PRICING[key];
}

/** USD cost of a token usage record at the rates in force at `at`. Unpriced models bill as 0. */
export function costOfUsage(model: string, usage: TokenUsage, at?: string): number {
  const p = pricingFor(model, at);
  if (!p) return 0;

  return (
    (usage.input * p.input +
      usage.output * p.output +
      usage.cacheWrite5m * p.cacheWrite5m +
      usage.cacheWrite1h * p.cacheWrite1h +
      usage.cacheRead * p.cacheRead) /
    1_000_000
  );
}

interface ModelLimits {
  contextWindow: number;
  maxOutput: number;
}

const MODEL_LIMITS: Record<string, ModelLimits> = {};

export function modelLimitsFor(model: string | null): ModelLimits | null {
  return typeof model === "string" && Object.hasOwn(MODEL_LIMITS, model)
    ? MODEL_LIMITS[model]
    : null;
}
