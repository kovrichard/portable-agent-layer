/** What the checks of every skill found so far, and whether their suggestions have earned to be shown. */

import { type EventText, textsOf } from "../bronze/event-texts";
import { appendEvent, type LoggedEvent } from "../bronze/events";
import { calibrationLabelEvents } from "../silver/calibration-labels";
import { forgottenIds } from "../silver/forgotten";
import { skillCheckEvents } from "../silver/skill-checks";
import { type SpeakVerdict, speakVerdict } from "./skill-check-due";

const DAY_MS = 86_400_000;
const DECK = "skill-check";

export const LABELS = ["right", "wrong"] as const;
export type Label = (typeof LABELS)[number];

export interface SkillCheck {
  id: string;
  ts: string;
  outcome: string;
  due: string | null;
  followed: string | null;
  useful: string | null;
  cause: string | null;
  evidence: Record<string, number>;
  suggestion: string | null;
  step: string | null;
  quote: string | null;
  label: Label | null;
}

export interface CheckedSkill {
  skill: string;
  uses: number;
  judged: number;
  costUsd: number;
  /** Newest first. */
  suggestions: SkillCheck[];
  checks: SkillCheck[];
}

export interface SkillCheckReport {
  days: number;
  skills: CheckedSkill[];
  labelled: Record<Label, number>;
  verdict: SpeakVerdict;
}

function labelsGiven(): Map<string, Label> {
  const given = calibrationLabelEvents().filter((event) => event.deck === DECK);

  return new Map(given.map((event) => [String(event.item), event.answer as Label]));
}

const textOrNull = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : null;

/** A refused answer's words stay in the log for an audit; they are no suggestion. */
function checkOf(
  event: LoggedEvent,
  text: EventText | undefined,
  label: Label | undefined
): SkillCheck {
  const told = event.outcome === "judged" ? text : undefined;

  return {
    id: event.id,
    ts: event.ts,
    outcome: String(event.outcome),
    due: textOrNull(event.due),
    followed: textOrNull(event.followed),
    useful: textOrNull(event.useful),
    cause: textOrNull(event.cause),
    evidence: (event.evidence ?? {}) as Record<string, number>,
    suggestion: textOrNull(told?.suggestion),
    step: textOrNull(told?.step),
    quote: textOrNull(told?.quote),
    label: label ?? null,
  };
}

const newestFirst = (a: { ts: string }, b: { ts: string }) => b.ts.localeCompare(a.ts);

function skillOf(skill: string, events: LoggedEvent[], checks: SkillCheck[]) {
  return {
    skill,
    uses: checks.length,
    judged: checks.filter((check) => check.outcome === "judged").length,
    costUsd: events.reduce((sum, event) => sum + (Number(event.costUsd) || 0), 0),
    suggestions: checks.filter((check) => check.suggestion !== null),
    checks,
  };
}

/** The skill with the newest suggestion first; those without one close the list. */
const bySuggestion = (a: CheckedSkill, b: CheckedSkill) =>
  (b.suggestions[0]?.ts ?? "").localeCompare(a.suggestions[0]?.ts ?? "") ||
  b.checks[0].ts.localeCompare(a.checks[0].ts);

export function skillCheckReport(
  days: number,
  skill?: string,
  now: Date = new Date()
): SkillCheckReport {
  const since = new Date(now.getTime() - days * DAY_MS).toISOString();
  const hidden = forgottenIds();
  const events = skillCheckEvents()
    .filter((e) => e.ts >= since && !hidden.has(e.id) && (!skill || e.skill === skill))
    .sort(newestFirst);
  const texts = textsOf(events, ["skill_check"]);
  const labels = labelsGiven();
  const count = (label: Label) => [...labels.values()].filter((l) => l === label).length;
  const labelled = { right: count("right"), wrong: count("wrong") };
  const bySkill = Map.groupBy(events, (event) => String(event.skill));

  return {
    days,
    skills: [...bySkill]
      .map(([name, own]) =>
        skillOf(
          name,
          own,
          own.map((event) => checkOf(event, texts.get(event.id), labels.get(event.id)))
        )
      )
      .sort(bySuggestion),
    labelled,
    verdict: speakVerdict(labelled.right, labelled.wrong),
  };
}

/** The full id of the one suggestion that starts with `id`; null when none or several do. */
function suggestionStartingWith(id: string): string | null {
  const found = skillCheckEvents().filter((e) => e.suggested && e.id.startsWith(id));

  return found.length === 1 ? found[0].id : null;
}

/** The user's word on a suggestion, which is what the bar counts; the newest one wins. */
export function labelSuggestion(id: string, label: Label): boolean {
  const item = suggestionStartingWith(id);
  if (!item) return false;

  return appendEvent("calibration_label", { deck: DECK, item, answer: label }) !== null;
}
