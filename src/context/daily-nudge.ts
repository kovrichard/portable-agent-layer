import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { paths } from "../core/paths";
import { isEnabled, isOptedIn } from "../core/settings";
import { localDay } from "../core/wall-clock";
import { loadEntityReviewNudge } from "../knowledge/entity-review";
import { waitingDrafts } from "../opinions/adaptation-rules";
import { loadAnalyzeNudge } from "../opinions/analyze-nudge";
import { draftNudge } from "../opinions/draft-nudge";
import { loadReactionAuditNudge } from "../opinions/reaction-audit";
import { withCurrentProject } from "../progress/project-names";

type ShownOn = Record<string, string>;

interface DueNudge {
  key: string;
  command: string;
  load: () => string;
  enabled?: () => boolean;
  /** Passed on a single time, not again the next day. */
  once?: true;
}

const DUE_NUDGES: DueNudge[] = [
  { key: "reaction-audit", command: "/reaction-audit", load: loadReactionAuditNudge },
  { key: "analyze", command: "/pal-analyze", load: loadAnalyzeNudge },
];

function entityReviewNudge(): DueNudge {
  return {
    key: "entity-review",
    command: "pal cli knowledge review",
    load: loadEntityReviewNudge,
    enabled: () => isEnabled("entityExtraction"),
  };
}

/** Each draft is its own reminder, and a reply that names its id has passed it on. */
function ruleDraftNudges(): DueNudge[] {
  return waitingDrafts().map((draft) => ({
    key: `rule-draft:${draft.id}`,
    command: draft.id,
    load: () => draftNudge(withCurrentProject(draft)),
    enabled: () => isEnabled("adaptationRules"),
    once: true,
  }));
}

function dueNudges(): DueNudge[] {
  return [...DUE_NUDGES, entityReviewNudge(), ...ruleDraftNudges()];
}

function dueRemindersOn(): boolean {
  return isOptedIn("dueReminders");
}

function isSwitchedOn(nudge: DueNudge): boolean {
  return (nudge.enabled ?? dueRemindersOn)();
}

function shownPath(): string {
  return resolve(paths.cache(), "nudges-shown.json");
}

function readShownOn(): ShownOn {
  try {
    return JSON.parse(readFileSync(shownPath(), "utf-8"));
  } catch {
    return {};
  }
}

/**
 * A reminder asks the user for something, so it stays until a reply has passed
 * it on, then rests for the rest of the day.
 */
export function pendingToday(
  key: string,
  reminder: string,
  now: Date = new Date()
): string {
  if (!reminder) return "";

  return readShownOn()[key] === localDay(now) ? "" : reminder;
}

function pending({ key, load, once }: DueNudge, now: Date): string {
  if (once) return readShownOn()[key] ? "" : load();

  return pendingToday(key, load(), now);
}

export function acknowledgeMentioned(reply: string, now: Date = new Date()): void {
  const mentioned = dueNudges().filter((nudge) => reply.includes(nudge.command));
  if (!mentioned.length) return;
  const today = localDay(now);
  const shownOn = readShownOn();

  for (const nudge of mentioned) shownOn[nudge.key] = today;
  writeFileSync(shownPath(), JSON.stringify(shownOn), "utf-8");
}

export function dueNudgeSections(now: Date = new Date()): string[] {
  return dueNudges()
    .filter(isSwitchedOn)
    .map((nudge) => pending(nudge, now))
    .filter(Boolean);
}

export function dueNudgeReminder(now: Date = new Date()): string | null {
  const sections = dueNudgeSections(now);
  if (!sections.length) return null;

  return [
    "Tell the user in one line at the end of this reply that the following is due, naming its command. This comes back every turn until a reply does.",
    ...sections,
  ].join("\n\n");
}
