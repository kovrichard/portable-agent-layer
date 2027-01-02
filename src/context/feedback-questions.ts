/**
 * The open questions about PAL's own work. Each type brings only its words and its
 * reasons; what is open is read from the store the answer goes to, so an answered
 * question leaves by itself.
 */

import { asReminderLine } from "../core/prompt-text";
import { isEnabled } from "../core/settings";
import { type AdaptationRule, waitingDrafts } from "../opinions/adaptation-rules";
import { withCurrentProject } from "../progress/project-names";
import { type SkillCheck, skillCheckReport } from "./skill-check-report";

const SUGGESTION_DAYS = 60;

/** Claude Code draws no text that holds a control character, and a turned direction misleads. */
const UNDRAWABLE = /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gu;

type QuestionKind = "skill-fix" | "rule";

export interface Question {
  id: string;
  kind: QuestionKind;
  /** What the answer is about, in the store it goes to. */
  subject: string;
  askedSince: string;
  text: string;
  reasons: string[];
}

const drawable = (text: string) => asReminderLine(text).replace(UNDRAWABLE, " ");

export const ruleQuestionId = (draft: string): string => `rule-${draft}`;

function aboutSkill(skill: string, check: SkillCheck): Question {
  const { id, ts, suggestion, step, quote } = check;

  return {
    id: `skill-${id.slice(0, 8)}`,
    kind: "skill-fix",
    subject: id,
    askedSince: ts,
    text: drawable(`Would this fix the skill ${skill}? ${suggestion}`),
    reasons: [
      ...(step ? [drawable(`The step: ${step}`)] : []),
      ...(quote ? [drawable(`What happened: ${quote}`)] : []),
      "Your answer marks the suggestion right or wrong. The skill is not changed.",
    ],
  };
}

function aboutRule(draft: AdaptationRule): Question {
  const where = draft.project ? `in ${draft.project} only` : "everywhere";
  const { cited, shown } = draft.draftedFrom ?? {};

  return {
    id: ruleQuestionId(draft.id),
    kind: "rule",
    subject: draft.id,
    askedSince: draft.createdAt,
    text: drawable(
      `Should I follow this rule ${where}? ${draft.when}: ${draft.steering}`
    ),
    reasons: [
      ...(cited
        ? [`It comes from ${cited} of your newest ${shown} such corrections.`]
        : []),
      ...draft.evidence.map(drawable),
    ],
  };
}

const suggestedFixes = (now: Date): Question[] =>
  skillCheckReport(SUGGESTION_DAYS, undefined, now).skills.flatMap(
    ({ skill, suggestions }) =>
      suggestions
        .filter((check) => check.label === null)
        .map((check) => aboutSkill(skill, check))
  );

const draftedRules = (): Question[] =>
  isEnabled("adaptationRules")
    ? waitingDrafts().map((draft) => aboutRule(withCurrentProject(draft)))
    : [];

/** Newest first. */
export const openQuestions = (now: Date = new Date()): Question[] =>
  [...suggestedFixes(now), ...draftedRules()].sort((a, b) =>
    b.askedSince.localeCompare(a.askedSince)
  );
