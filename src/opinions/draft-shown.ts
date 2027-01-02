import { appendEvent } from "../bronze/events";
import { localDay } from "../core/wall-clock";
import { ruleDraftEvents } from "../silver/rule-drafts";

/** The user met the draft, in a reply or in the feedback row; once a day is enough to know. */
export function noteDraftShown(draft: string, now: Date = new Date()): void {
  const today = localDay(now);
  const isNoted = ruleDraftEvents(now).some(
    (e) =>
      e.type === "rule_draft_shown" &&
      e.rule === draft &&
      localDay(new Date(e.ts)) === today
  );
  if (!isNoted)
    appendEvent("rule_draft_shown", { rule: draft }, { ts: now.toISOString() });
}
