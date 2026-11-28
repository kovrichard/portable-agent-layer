/**
 * Adaptation rules: "when this happens, steer like this", learned from the
 * user's corrections. A rule starts as a draft and only steers once the user
 * approves it. A denied rule stays on record so the same rule is not drafted again.
 * An opinion is an approved rule without a trigger: it steers every session, so
 * the opinions together are capped, and a new one past the cap is refused.
 */

import { randomUUID } from "node:crypto";
import { appendEvent } from "../bronze/events";
import { readRuleLog, saveRule } from "./rule-log";

/** "merged" is a widening whose trigger was folded into the rule it widens. */
type RuleStatus = "draft" | "approved" | "denied" | "retired" | "merged";
type Decision = "approved" | "denied" | "opinion";

export const OPINION_CAP = 8;
export const OPINION_CHARS = 1500;

export interface RuleTrigger {
  /** Whether the pattern is matched against the user's prompt or the assistant's reply. */
  side: "prompt" | "reply";
  pattern: string;
}

/** Where the trigger fired when replayed over the turn log. */
export interface TriggerProof {
  firedCorrections: number;
  corrections: number;
  firedOrdinary: number;
  ordinary: number;
}

export interface DraftInput {
  when: string;
  /** Absent when the situation shows in no text a pattern could match; it can only be an opinion. */
  trigger?: RuleTrigger;
  steering: string;
  /** The correction kind the rule prevents; its rate measures the rule. */
  kind?: string;
  evidence: string[];
  /** How to tell from a reply whether the steering was followed. */
  check?: string;
  proof?: TriggerProof;
  /** The approved rule whose trigger this draft replaces with a wider one. */
  widens?: string;
  /** Its trigger failed the proof, so it can only be kept as an opinion or denied. */
  offer?: "opinion-only";
  /** Why it cannot be kept as an opinion: too few corrections of its kind, or another targets it. */
  opinionGate?: OpinionGate;
}

export type OpinionGate = { corrections: number } | { duplicates: string };

export interface AdaptationRule extends DraftInput {
  id: string;
  status: RuleStatus;
  /** "always" makes an approved rule an opinion, injected every session. */
  delivery?: "always";
  createdAt: string;
  decidedAt?: string;
  retiredAt?: string;
}

export function isOpinion(rule: AdaptationRule): boolean {
  return rule.status === "approved" && rule.delivery === "always";
}

type Deliverable = Pick<AdaptationRule, "delivery" | "trigger"> & { status: string };

export function isTriggerRule<R extends Deliverable>(
  rule: R
): rule is R & { trigger: RuleTrigger } {
  return rule.status === "approved" && rule.delivery !== "always" && !!rule.trigger;
}

/** Every rule but the widenings already folded into the rule they widen. */
export function readRules(): AdaptationRule[] {
  return readRuleLog<AdaptationRule>().filter((rule) => rule.status !== "merged");
}

function opinionLine(rule: Pick<AdaptationRule, "when" | "steering">): string {
  return `- ${rule.when}: ${rule.steering}`;
}

export function opinionsContext(): string {
  const opinions = readRules().filter(isOpinion);
  if (opinions.length === 0) return "";

  return [
    "## Opinions",
    "The user approved these from past corrections. Follow them on every turn:",
    ...opinions.map(opinionLine),
  ].join("\n");
}

function sameKindOpinion(rules: AdaptationRule[], added: AdaptationRule): string | null {
  const taken = added.kind && rules.find((r) => isOpinion(r) && r.kind === added.kind);

  return taken
    ? `Opinion ${taken.id} already targets ${added.kind}, and two would share one rate; retire it first`
    : null;
}

function opinionRefusal(rules: AdaptationRule[], added: AdaptationRule): string | null {
  const opinions = [...rules.filter(isOpinion), added];
  const sameKind = sameKindOpinion(rules, added);
  if (sameKind) return sameKind;

  if (opinions.length > OPINION_CAP)
    return `Opinions are capped at ${OPINION_CAP}; retire one first`;
  const size = opinions.map(opinionLine).join("\n").length;
  if (size > OPINION_CHARS)
    return `Opinions are capped at ${OPINION_CHARS} characters, this one would make ${size}; retire one first`;

  return null;
}

type DecideResult = { ok: true; rule: AdaptationRule } | { ok: false; reason: string };

export function addDraft(input: DraftInput): AdaptationRule {
  const rule: AdaptationRule = {
    ...input,
    id: randomUUID().slice(0, 8),
    status: "draft",
    createdAt: new Date().toISOString(),
  };
  saveRule(rule);

  return rule;
}

function approveWidening(
  rules: AdaptationRule[],
  widening: AdaptationRule
): DecideResult {
  const target = rules.find((r) => r.id === widening.widens);
  if (target?.status !== "approved")
    return { ok: false, reason: `Rule ${widening.widens} is not an approved rule` };
  const widened: AdaptationRule = {
    ...target,
    trigger: widening.trigger,
    evidence: [...target.evidence, ...widening.evidence],
    proof: widening.proof,
  };
  saveRule(widened);
  saveRule({ ...widening, status: "merged", decidedAt: new Date().toISOString() });

  return { ok: true, rule: widened };
}

function decided(rule: AdaptationRule, decision: Decision): AdaptationRule {
  const decidedAt = new Date().toISOString();

  if (decision === "opinion")
    return { ...rule, status: "approved", delivery: "always", decidedAt };

  return { ...rule, status: decision, decidedAt };
}

function replaceRule(rule: AdaptationRule): DecideResult {
  saveRule(rule);

  return { ok: true, rule };
}

function gateReason(gate: OpinionGate): string {
  return "corrections" in gate
    ? `its kind has only ${gate.corrections} corrections`
    : `${gate.duplicates} already targets its kind`;
}

function decisionRefusal(rule: AdaptationRule, decision: Decision): string | null {
  if (decision === "opinion" && rule.widens)
    return `Rule ${rule.id} widens a trigger; it cannot be an opinion`;

  if (decision === "opinion" && !rule.kind)
    return `Rule ${rule.id} has no correction kind, so its effect could not be measured`;

  if (decision === "opinion" && rule.opinionGate)
    return `Rule ${rule.id} cannot be an opinion: ${gateReason(rule.opinionGate)}`;

  if (decision === "approved" && !rule.trigger)
    return `Rule ${rule.id} has no trigger; keep it as an opinion or deny it`;

  if (decision === "approved" && rule.offer === "opinion-only")
    return `Rule ${rule.id}'s trigger did not prove; keep it as an opinion or deny it`;

  return null;
}

export function recordRuleDecision(rule: string, decision: string): void {
  appendEvent("rule_decision", { rule, decision });
}

function recordedIfOk(id: string, decision: string, result: DecideResult): DecideResult {
  if (result.ok) recordRuleDecision(id, decision);

  return result;
}

export function decideRule(id: string, decision: Decision): DecideResult {
  return recordedIfOk(id, decision, applyDecision(id, decision));
}

function applyDecision(id: string, decision: Decision): DecideResult {
  const rules = readRules();
  const rule = rules.find((r) => r.id === id);
  if (!rule) return { ok: false, reason: `No rule with id ${id}` };

  if (rule.status !== "draft")
    return { ok: false, reason: `Rule ${id} was already ${rule.status}` };
  const refused = decisionRefusal(rule, decision);
  if (refused) return { ok: false, reason: refused };

  if (rule.widens && decision === "approved") return approveWidening(rules, rule);
  const result = decided(rule, decision);
  const refusal = isOpinion(result) ? opinionRefusal(rules, result) : null;

  return refusal ? { ok: false, reason: refusal } : replaceRule(result);
}

export interface OpinionInput {
  when: string;
  steering: string;
  kind: string;
  evidence: string[];
}

export function addOpinion(input: OpinionInput): DecideResult {
  const now = new Date().toISOString();
  const opinion: AdaptationRule = {
    ...input,
    id: randomUUID().slice(0, 8),
    status: "approved",
    delivery: "always",
    createdAt: now,
    decidedAt: now,
  };
  const rules = readRules();
  const refusal = opinionRefusal(rules, opinion);
  if (refusal) return { ok: false, reason: refusal };
  saveRule(opinion);
  recordRuleDecision(opinion.id, "added");

  return { ok: true, rule: opinion };
}

export function retireRule(id: string): DecideResult {
  return recordedIfOk(id, "retired", applyRetirement(id));
}

function applyRetirement(id: string): DecideResult {
  const rule = readRules().find((r) => r.id === id);
  if (!rule) return { ok: false, reason: `No rule with id ${id}` };

  if (rule.status !== "approved")
    return { ok: false, reason: `Rule ${id} is ${rule.status}, not approved` };

  return replaceRule({
    ...rule,
    status: "retired",
    retiredAt: new Date().toISOString(),
  });
}
