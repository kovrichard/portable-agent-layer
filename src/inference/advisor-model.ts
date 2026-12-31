/**
 * The advisor setting: per agent, off, a tier, or a model id passed to the
 * agent as it is. An agent with no entry is off, so nobody gets the advisor
 * until they turn it on.
 */

import type { AgentName } from "../core/agent-registry";
import { raw as readSettings } from "../core/settings";
import {
  type FixedModelRoute,
  INFERENCE_TIERS,
  type InferenceTier,
  inferenceModel,
} from "./models";

export const ADVISOR_CALLER = "advisor";
const OFF = "off";

export type AdvisorChoice = { off: true } | { tier: InferenceTier } | { model: string };

/** The agents whose session the advisor can read; the rest accept a value and do nothing yet. */
const ADVISOR_ROUTES: Partial<Record<AgentName, FixedModelRoute>> = {
  claude: "claude-spawn",
};

const isTier = (value: string): value is InferenceTier =>
  (INFERENCE_TIERS as readonly string[]).includes(value);

export function advisorChoice(
  agent: string,
  value: unknown = readSettings().advisor?.[agent]
): AdvisorChoice {
  const text = typeof value === "string" ? value.trim() : "";
  const word = text.toLowerCase();
  if (!word || word === OFF) return { off: true };

  return isTier(word) ? { tier: word } : { model: text };
}

export const advisorSupported = (agent: string): boolean =>
  Object.hasOwn(ADVISOR_ROUTES, agent);

/** The id a pinned advisor model replaces the tier's with, on the route of the agent it is pinned for. */
export function pinnedAdvisorModel(
  route: FixedModelRoute,
  caller?: string
): string | undefined {
  if (caller !== ADVISOR_CALLER) return undefined;
  const agent = Object.entries(ADVISOR_ROUTES).find(([, r]) => r === route)?.[0];
  const choice = agent ? advisorChoice(agent) : { off: true as const };

  return "model" in choice ? choice.model : undefined;
}

/** What an agent's advisor setting resolves to, for help text: "flagship → claude-fable-5-2". */
export function advisorResolution(agent: AgentName): string {
  const choice = advisorChoice(agent);
  if ("off" in choice) return OFF;

  if ("model" in choice) return `${choice.model} (pinned)`;
  const route = ADVISOR_ROUTES[agent];

  return route ? `${choice.tier} → ${inferenceModel(route, choice.tier)}` : choice.tier;
}
