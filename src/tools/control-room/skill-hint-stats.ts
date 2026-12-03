import type { SkillHint } from "../../silver/skill-hints";

interface TriggerStats {
  trigger: string;
  hints: number;
  misfires: number;
}

export interface HintStats {
  hints: number;
  used: number;
  misfired: number;
  /** Used out of the hints already decided; null until one is. */
  precision: number | null;
  triggers: TriggerStats[];
}

/** A hint counts toward every trigger that matched it. */
function triggerStats(hints: SkillHint[]): TriggerStats[] {
  const byTrigger = Map.groupBy(
    hints.flatMap((h) => h.triggers.map((trigger) => ({ trigger, hint: h }))),
    (t) => t.trigger
  );

  return [...byTrigger]
    .map(([trigger, own]) => ({
      trigger,
      hints: own.length,
      misfires: own.filter((t) => t.hint.verdict === "misfired").length,
    }))
    .sort(
      (a, b) =>
        b.misfires - a.misfires || b.hints - a.hints || a.trigger.localeCompare(b.trigger)
    );
}

export function hintStats(hints: SkillHint[]): HintStats {
  const used = hints.filter((h) => h.verdict === "used").length;
  const misfired = hints.filter((h) => h.verdict === "misfired").length;
  const decided = used + misfired;

  return {
    hints: hints.length,
    used,
    misfired,
    precision: decided === 0 ? null : used / decided,
    triggers: triggerStats(hints),
  };
}
