/**
 * How long a rule draft waits for the user. The first session they sit at passes it
 * on. Without an answer it comes back after 1, 2 and 4 more days of work, and lapses
 * after 8, so a draft nobody answers holds the others back for about 15 such days.
 *
 * The gaps double because a draft missed in a busy reply is best repeated the next
 * day, while one passed over twice needs another day and other work, not more often.
 * 8 is longer than a working week, so the last wait holds every weekday. Days count
 * only when the user worked, so neither a holiday nor a nightly job uses them up.
 */

import { currentChannel, isHeadless } from "../bronze/channel";
import { isEnabled } from "../core/settings";
import { localDay } from "../core/wall-clock";
import {
  type AdaptationRule,
  lapseDraft,
  waitingDrafts,
} from "../opinions/adaptation-rules";
import { draftNudge } from "../opinions/draft-nudge";
import { noteDraftShown } from "../opinions/draft-shown";
import { scopeOf } from "../progress/progress-tree";
import { withCurrentProject } from "../progress/project-names";
import { readRun } from "../safety/run-mode";
import { daysWorkedAfter } from "../silver/days-worked";
import { ruleDraftEvents } from "../silver/rule-drafts";
import { rowAsksAbout } from "./feedback-row";

const REMIND_AFTER_DAYS = [1, 2, 4];
const LAPSE_AFTER_DAYS = 8;
const DAYS_LEFT_TO_ROW = 1;

interface Wait {
  shownOn: string[];
  /** Days worked since a reply last passed the draft on, or since it was drafted. */
  quietDays: number;
}

function waitOf(draft: AdaptationRule, now: Date): Wait {
  const shown = ruleDraftEvents(now).filter(
    (e) => e.type === "rule_draft_shown" && e.rule === draft.id
  );
  const since = new Date(shown.at(-1)?.ts ?? draft.createdAt);

  return {
    shownOn: [...new Set(shown.map((e) => localDay(new Date(e.ts))))],
    quietDays: daysWorkedAfter(since, now),
  };
}

function isReminderDue({ shownOn, quietDays }: Wait): boolean {
  const gap = [0, ...REMIND_AFTER_DAYS][shownOn.length];

  return gap !== undefined && quietDays >= gap;
}

function isUnattended(now: Date): boolean {
  const run = readRun(scopeOf(process.cwd()), now);

  return run?.kind === "unattended" && !run.done;
}

function somebodyReadsReplies(now: Date): boolean {
  return (
    !isHeadless(process.env.CLAUDE_CODE_ENTRYPOINT, currentChannel()) &&
    !isUnattended(now)
  );
}

/**
 * One voice is enough, and only Claude Code has the row. A row the user does not see
 * (collapsed, or not drawn there) leaves no trace, so after a day of work without one
 * the agent asks.
 */
const isLeftToRow = (draft: AdaptationRule, { quietDays }: Wait, now: Date): boolean =>
  process.env.CLAUDE_CODE_ENTRYPOINT !== undefined &&
  quietDays <= DAYS_LEFT_TO_ROW &&
  rowAsksAbout(draft.id, now);

function isForAgent(draft: AdaptationRule, now: Date): boolean {
  const wait = waitOf(draft, now);

  return isReminderDue(wait) && !isLeftToRow(draft, wait, now);
}

export function draftReminders(now: Date = new Date()): string[] {
  if (!isEnabled("adaptationRules")) return [];
  const drafts = waitingDrafts();
  if (drafts.length === 0 || !somebodyReadsReplies(now)) return [];

  return drafts
    .filter((draft) => isForAgent(draft, now))
    .map((draft) => draftNudge(withCurrentProject(draft)));
}

/** A reply that names a draft's id has passed it on, when the user is there to read it. */
export function notePassedOn(reply: string, now: Date = new Date()): void {
  const named = waitingDrafts().filter((draft) => reply.includes(draft.id));
  if (named.length === 0 || !somebodyReadsReplies(now)) return;

  for (const draft of named) noteDraftShown(draft.id, now);
}

export function lapseUnanswered(now: Date = new Date()): void {
  if (!isEnabled("adaptationRules")) return;

  for (const draft of waitingDrafts()) {
    if (waitOf(draft, now).quietDays >= LAPSE_AFTER_DAYS) lapseDraft(draft);
  }
}
