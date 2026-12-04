import type { SkillHint } from "../../silver/skill-hints";

interface Tally {
  hints: number;
  used: number;
  misfired: number;
  /** Used out of the hints already decided; null until one is. */
  precision: number | null;
}

interface TriggerStats extends Tally {
  trigger: string;
}

export interface HintStats extends Tally {
  triggers: TriggerStats[];
}

function tally(hints: SkillHint[]): Tally {
  const used = hints.filter((h) => h.verdict === "used").length;
  const misfired = hints.filter((h) => h.verdict === "misfired").length;
  const decided = used + misfired;

  return {
    hints: hints.length,
    used,
    misfired,
    precision: decided === 0 ? null : used / decided,
  };
}

/** A hint counts toward every trigger that matched it. */
function triggerStats(hints: SkillHint[]): TriggerStats[] {
  const byTrigger = Map.groupBy(
    hints.flatMap((h) => h.triggers.map((trigger) => ({ trigger, hint: h }))),
    (t) => t.trigger
  );

  return [...byTrigger]
    .map(([trigger, own]) => ({ trigger, ...tally(own.map((t) => t.hint)) }))
    .sort(
      (a, b) =>
        b.misfired - a.misfired || b.hints - a.hints || a.trigger.localeCompare(b.trigger)
    );
}

export function hintStats(hints: SkillHint[]): HintStats {
  return { ...tally(hints), triggers: triggerStats(hints) };
}
