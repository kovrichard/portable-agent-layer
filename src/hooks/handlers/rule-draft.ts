/**
 * After a confirmed correction: when its kind has come back often enough and no
 * draft waits for the user, ask once for a rule that would have prevented it.
 * Whatever comes of it, a failed call included, is a `rule_draft` event from which
 * the next count starts, so a kind costs at most one call per count.
 */

import { appendEvent } from "../../bronze/events";
import { lapseUnanswered } from "../../context/draft-reminders";
import { isEnabled } from "../../core/settings";
import { inference } from "../../inference/inference";
import type { InferenceResult } from "../../inference/inference-types";
import {
  type AdaptationRule,
  addDraft,
  isAnsweredAlready,
  readRules,
  waitingDrafts,
} from "../../opinions/adaptation-rules";
import {
  type RequestedTurn,
  readTurns,
  withRequests,
} from "../../opinions/adaptation-turns";
import { type DueKind, dueKind } from "../../opinions/draft-due";
import {
  type DraftedRule,
  type DraftVerdict,
  drafterRequest,
  evidenceOf,
  parseDraft,
  shownOf,
} from "../../opinions/rule-drafter";
import { scopeOfRule, withCurrentProject } from "../../progress/project-names";
import { projectsOfTurns } from "../../progress/turn-projects";
import { ruleDraftEvents } from "../../silver/rule-drafts";

/** Half a year: older corrections were made to other models and habits. */
const COUNTED_DAYS = 180;

function dueNow(): DueKind<RequestedTurn> | null {
  lapseUnanswered();

  if (waitingDrafts().length > 0) return null;

  return dueKind(withRequests(readTurns(COUNTED_DAYS)), ruleDraftEvents());
}

/** The rules that apply, or applied, where these corrections were made. */
function rulesReaching(projects: (string | null)[]): AdaptationRule[] {
  return readRules()
    .map(withCurrentProject)
    .filter((rule) => rule.project === undefined || projects.includes(rule.project));
}

/** One project when every correction comes from it, otherwise everywhere. */
function scopeOf(cited: RequestedTurn[]): { project?: string } {
  const [project, ...others] = new Set(projectsOfTurns(cited));

  return project && others.length === 0 ? { project } : {};
}

function saveDraft(kind: string, rule: DraftedRule, shown: number): string {
  const { when, steering, cited } = rule;

  return addDraft({
    when,
    steering,
    kind,
    ...scopeOf(cited),
    evidence: evidenceOf(cited),
    draftedFrom: { cited: cited.length, shown },
  }).id;
}

interface Outcome {
  outcome: DraftVerdict["outcome"] | "failed" | "already-answered" | "overtaken";
  rule?: string;
}

/** A parallel session may have drafted for the same corrections while this one waited for its answer. */
function settle(kind: string, shown: RequestedTurn[], answer: InferenceResult): Outcome {
  if (!answer.success) return { outcome: "failed" };
  const verdict = parseDraft(answer.output ?? "", shown);
  if (verdict.outcome !== "drafted") return verdict;
  const { rule } = verdict;

  if (isAnsweredAlready(rule, scopeOfRule(scopeOf(rule.cited))))
    return { outcome: "already-answered" };

  return waitingDrafts().length > 0
    ? { outcome: "overtaken" }
    : { outcome: "drafted", rule: saveDraft(kind, rule, shown.length) };
}

export async function draftRuleWhenDue(session?: string): Promise<void> {
  const due = isEnabled("adaptationRules") ? dueNow() : null;
  if (!due) return;
  const { kind, number, corrections } = due;
  const shown = shownOf(corrections);
  const rules = rulesReaching(projectsOfTurns(shown));
  const answer = await inference(drafterRequest(kind, shown, rules, session));
  appendEvent(
    "rule_draft",
    { kind, ...settle(kind, shown, answer), counted: corrections.length, number },
    { session, content: { answer: answer.output ?? answer.error ?? "" } }
  );
}
