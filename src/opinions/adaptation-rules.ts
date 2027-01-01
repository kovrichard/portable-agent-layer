/**
 * Adaptation rules: "when this happens, steer like this", learned from the
 * user's corrections. A rule starts as a draft and only steers once the user
 * approves it, which makes it an opinion: it steers every session, everywhere or
 * in one project only. A denied rule stays on record so the same rule is not
 * drafted again. A rule with a trigger is one an earlier PAL drafted and the user
 * approved; it steers only when its trigger matches.
 */

import { randomUUID } from "node:crypto";
import { appendEvent } from "../bronze/events";
import { withoutReminderTags } from "../core/prompt-text";
import { readRuleLog, saveRule } from "./rule-log";

/**
 * "merged" is a wider trigger an earlier PAL folded into the rule it widens.
 * "set-aside" is never written: it is how a draft of an earlier PAL reads.
 */
type RuleStatus = "draft" | "approved" | "denied" | "retired" | "merged" | "set-aside";
type Decision = "approved" | "denied";

export interface RuleTrigger {
  /** Whether the pattern is matched against the user's prompt or the assistant's reply. */
  side: "prompt" | "reply";
  pattern: string;
}

/** Where the trigger fired when an earlier PAL replayed it over the turn log. */
export interface TriggerProof {
  firedCorrections: number;
  corrections: number;
  firedOrdinary: number;
  ordinary: number;
}

/** How many of the corrections PAL looked at the rule would have prevented. */
interface DraftedFrom {
  cited: number;
  shown: number;
}

export interface OpinionInput {
  when: string;
  steering: string;
  /** The correction kind the rule prevents; its rate measures the rule. */
  kind?: string;
  evidence: string[];
}

export interface DraftInput extends OpinionInput {
  draftedFrom: DraftedFrom;
  /** The only project the cited corrections come from, as it is named now. */
  project?: string;
}

export interface AdaptationRule extends OpinionInput {
  id: string;
  status: RuleStatus;
  draftedFrom?: DraftedFrom;
  trigger?: RuleTrigger;
  /** How to tell from a reply whether the steering was followed. */
  check?: string;
  proof?: TriggerProof;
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

export function isTriggerRule(
  rule: AdaptationRule
): rule is AdaptationRule & { trigger: RuleTrigger } {
  return rule.status === "approved" && rule.delivery !== "always" && !!rule.trigger;
}

/** An earlier PAL drafted after every correction and told nobody, so those drafts wait for no answer. */
const asItStands = (rule: AdaptationRule): AdaptationRule =>
  rule.status === "draft" && !rule.draftedFrom ? { ...rule, status: "set-aside" } : rule;

/** Every rule but the widenings already folded into the rule they widen. */
export function readRules(): AdaptationRule[] {
  return readRuleLog<AdaptationRule>()
    .filter((rule) => rule.status !== "merged")
    .map(asItStands);
}

export const waitingDrafts = (): AdaptationRule[] =>
  readRules().filter((rule) => rule.status === "draft");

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

function decided(rule: AdaptationRule, decision: Decision): AdaptationRule {
  const decidedAt = new Date().toISOString();

  return decision === "approved"
    ? { ...rule, status: "approved", delivery: "always", decidedAt }
    : { ...rule, status: "denied", decidedAt };
}

function replaceRule(rule: AdaptationRule): Decided {
  saveRule(rule);

  return { ok: true, rule };
}

const whyNoDraft = ({ id, status }: AdaptationRule): string =>
  status === "set-aside"
    ? `Rule ${id} was set aside; to have it steer, write it with \`pal cli rule add-opinion\``
    : `Rule ${id} was already ${status}`;

/** `scope` is the project an opinion was given, null for everywhere; absent when the decision sets none. */
export function recordRuleDecision(
  rule: string,
  decision: string,
  scope?: string | null
): void {
  appendEvent("rule_decision", { rule, decision, scope });
}

export function decideRule(id: string, decision: Decision): DecideResult {
  const rule = readRules().find((r) => r.id === id);
  if (!rule) return { ok: false, reason: `No rule with id ${id}` };

  if (rule.status !== "draft") return { ok: false, reason: whyNoDraft(rule) };
  const result = replaceRule(decided(rule, decision));
  const scope = decision === "approved" ? (rule.project ?? null) : undefined;
  recordRuleDecision(id, decision, scope);

  return result;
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
  const rule = readRules().find((r) => r.id === id);
  if (!rule) return { ok: false, reason: `No rule with id ${id}` };

  if (rule.status !== "approved")
    return { ok: false, reason: `Rule ${id} is ${rule.status}, not approved` };
  const result = replaceRule({
    ...rule,
    status: "retired",
    retiredAt: new Date().toISOString(),
  });
  recordRuleDecision(id, "retired");

  return result;
}
