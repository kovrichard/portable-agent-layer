/**
 * Adaptation rules: "when this happens, steer like this", learned from the
 * user's corrections. A rule starts as a draft and only steers once the user
 * approves it. A denied rule stays on record so the same rule is not drafted again.
 * An opinion is an approved rule without a trigger: it steers every session,
 * everywhere or in one project only.
 */

import { randomUUID } from "node:crypto";
import { appendEvent } from "../bronze/events";
import { withoutReminderTags } from "../core/prompt-text";
import { readRuleLog, saveRule } from "./rule-log";

/** "merged" is a widening whose trigger was folded into the rule it widens. */
type RuleStatus = "draft" | "approved" | "denied" | "retired" | "merged";
type Decision = "approved" | "denied" | "opinion";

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
}

export interface AdaptationRule extends DraftInput {
  id: string;
  status: RuleStatus;
  /** "always" makes an approved rule an opinion, injected every session. */
  delivery?: "always";
  /** The only project the opinion steers, as it was named then; absent means everywhere. */
  project?: string;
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

/** A project's current name, then its former ones: a rule keeps the name it was saved under. */
export type ProjectNames = readonly [string, ...string[]];

/** Where an opinion applies: in one project, or everywhere (null). */
export type RuleScope = ProjectNames | null;

function isIn(scope: RuleScope, rule: AdaptationRule): boolean {
  if (scope === null) return rule.project === undefined;

  return rule.project !== undefined && scope.includes(rule.project);
}

export function opinionsIn(scope: RuleScope): AdaptationRule[] {
  return readRules().filter((rule) => isOpinion(rule) && isIn(scope, rule));
}

function opinionLine(rule: Pick<AdaptationRule, "when" | "steering">): string {
  return withoutReminderTags(`- ${rule.when}: ${rule.steering}`);
}

function opinionsSection(scope: RuleScope, heading: string[]): string {
  const opinions = opinionsIn(scope);

  return opinions.length === 0
    ? ""
    : [...heading, ...opinions.map(opinionLine)].join("\n");
}

export function opinionsContext(): string {
  return opinionsSection(null, [
    "## Opinions",
    "The user approved these from past corrections. Follow them on every turn:",
  ]);
}

export function projectOpinionsContext(names: ProjectNames): string {
  return opinionsSection(names, [
    `## Opinions for ${names[0]} only`,
    "The user wants these in this project. Follow them on every turn:",
  ]);
}

/** An empty digest leaves its file as it was, so once the last opinion left, the text says so. */
export function opinionsDigest(): string {
  const hadOpinions = readRules().some((rule) => rule.delivery === "always");

  return opinionsContext() || (hadOpinions ? "## Opinions\nNone apply everywhere." : "");
}

/** "unchanged" marks a rule that already was as asked, so nothing was written. */
interface Decided {
  ok: true;
  rule: AdaptationRule;
  unchanged?: true;
}

type DecideResult = Decided | { ok: false; reason: string };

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

function replaceRule(rule: AdaptationRule): Decided {
  saveRule(rule);

  return { ok: true, rule };
}

function decisionRefusal(rule: AdaptationRule, decision: Decision): string | null {
  if (decision === "opinion" && rule.widens)
    return `Rule ${rule.id} widens a trigger; it cannot be an opinion`;

  if (decision === "approved" && !rule.trigger)
    return `Rule ${rule.id} has no trigger; keep it as an opinion or deny it`;

  if (decision === "approved" && rule.offer === "opinion-only")
    return `Rule ${rule.id}'s trigger did not prove; keep it as an opinion or deny it`;

  return null;
}

/** `scope` is the project an opinion was given, null for everywhere; absent when the decision sets none. */
export function recordRuleDecision(
  rule: string,
  decision: string,
  scope?: string | null
): void {
  appendEvent("rule_decision", { rule, decision, scope });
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

  return replaceRule(decided(rule, decision));
}

export interface OpinionInput {
  when: string;
  steering: string;
  kind?: string;
  evidence: string[];
}

/** A project also hears what applies everywhere, so the same words there count too. */
function sameWordsIn(
  scope: RuleScope,
  { when, steering }: OpinionInput,
  besides?: string
): AdaptationRule | undefined {
  return [...opinionsIn(scope), ...opinionsIn(null)].find(
    (r) => r.id !== besides && r.when === when && r.steering === steering
  );
}

function placed(opinion: AdaptationRule, scope: RuleScope): AdaptationRule {
  const { project: _former, ...everywhere } = opinion;

  return scope === null ? everywhere : { ...everywhere, project: scope[0] };
}

export function addOpinion(input: OpinionInput, scope: RuleScope = null): Decided {
  const saved = sameWordsIn(scope, input);
  if (saved) return { ok: true, rule: saved, unchanged: true };
  const now = new Date().toISOString();
  const opinion: AdaptationRule = {
    ...input,
    id: randomUUID().slice(0, 8),
    status: "approved",
    delivery: "always",
    createdAt: now,
    decidedAt: now,
  };
  const result = replaceRule(placed(opinion, scope));
  recordRuleDecision(opinion.id, "added", scope?.[0] ?? null);

  return result;
}

export function moveOpinion(id: string, scope: RuleScope): DecideResult {
  const rule = readRules().find((r) => r.id === id);
  if (!rule) return { ok: false, reason: `No rule with id ${id}` };

  if (!isOpinion(rule))
    return {
      ok: false,
      reason: `Rule ${id} is no standing opinion, so it cannot be kept to one project`,
    };

  if (isIn(scope, rule)) return { ok: true, rule, unchanged: true };
  const twin = sameWordsIn(scope, rule, id);
  if (twin)
    return {
      ok: false,
      reason: `Rule ${twin.id} already says this there; retire ${id} instead`,
    };
  const result = replaceRule(placed(rule, scope));
  recordRuleDecision(id, "moved", scope?.[0] ?? null);

  return result;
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
