/** What the checks of every skill found so far, and whether their suggestions have earned to be shown. */

import { type EventText, textsOf } from "../bronze/event-texts";
import { appendEvent, type LoggedEvent } from "../bronze/events";
import { calibrationLabelEvents } from "../silver/calibration-labels";
import { forgottenIds } from "../silver/forgotten";
import { checksMade, oncePerUse, skillCheckEvents } from "../silver/skill-checks";
import { type SpeakVerdict, speakVerdict } from "./skill-check-due";
import { type Quoted, quotedText } from "./skill-check-steps";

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

interface KnownTexts {
  checks: Map<string, EventText>;
  /** The events the quotes stand in. */
  sources: Map<string, EventText>;
}

const quotedIn = (text: EventText | undefined) => text?.quoted as Quoted | undefined;

/** The checks' own words, without those whose model was shown something the user has since told PAL to forget. */
function textsFor(events: readonly LoggedEvent[], forgotten: Set<string>): KnownTexts {
  const stored = textsOf(events, ["skill_check"]);
  const checks = new Map(
    [...stored].filter(([, text]) => {
      const shown = Array.isArray(text.shown) ? text.shown : [];

      return !shown.some((id) => forgotten.has(String(id)));
    })
  );
  const places = [...checks.values()].flatMap((text) => {
    const { id, ts } = quotedIn(text) ?? {};

    return id && ts ? [{ id, ts }] : [];
  });

  return { checks, sources: textsOf(places, ["turn", "reply", "tool_call"]) };
}

/** A refused answer's words stay in the log for an audit; they are no suggestion. */
function checkOf(
  event: LoggedEvent,
  { checks, sources }: KnownTexts,
  label: Label | undefined
): SkillCheck {
  const told = event.outcome === "judged" ? checks.get(event.id) : undefined;
  const quoted = quotedIn(told);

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
    quote: quoted ? quotedText(quoted, sources.get(quoted.id ?? "")) : null,
    label: label ?? null,
  };
}

const newestFirst = (a: { ts: string }, b: { ts: string }) => b.ts.localeCompare(a.ts);

const costOf = (made: readonly LoggedEvent[]) =>
  made.reduce((sum, event) => sum + (Number(event.costUsd) || 0), 0);

function skillOf(skill: string, costUsd: number, checks: SkillCheck[]) {
  return {
    skill,
    uses: checks.length,
    judged: checks.filter((check) => check.outcome === "judged").length,
    costUsd,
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
  const forgotten = forgottenIds();
  const made = checksMade().filter(
    (e) => e.ts >= since && !forgotten.has(e.id) && (!skill || e.skill === skill)
  );
  const texts = textsFor(made, forgotten);
  const labels = labelsGiven();
  const count = (label: Label) => [...labels.values()].filter((l) => l === label).length;
  const labelled = { right: count("right"), wrong: count("wrong") };
  const bySkill = Map.groupBy(made, (event) => String(event.skill));

  return {
    days,
    skills: [...bySkill]
      .map(([name, own]) =>
        skillOf(
          name,
          costOf(own),
          oncePerUse(own)
            .sort(newestFirst)
            .map((event) => checkOf(event, texts, labels.get(event.id)))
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
