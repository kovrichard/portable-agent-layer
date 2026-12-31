/**
 * Whether the user keeps what the agent did without being asked in a project,
 * and whether being corrected for not doing what was asked became more common.
 * The bars were set before the first project was switched to proactive.
 */

import { type SettingTree, withValueAt } from "../core/setting-path";
import type { PalSettingsData } from "../core/settings";
import { readTurns, type Turn } from "../opinions/adaptation-turns";
import type { CorrectionKindName } from "../opinions/correction-kind";
import { type OpinionEffect, opinionEffect } from "../opinions/correction-rates";
import { replyModesSince } from "../silver/reply-modes";
import { loggedReverts, type Revert } from "../silver/reverts";
import { settingChanges } from "../silver/setting-changes";
import { type UnaskedWork, unaskedWorkSince } from "../silver/unasked-work";
import { actsUnasked } from "./mode";

const DAY_MS = 86_400_000;
const BASELINE_DAYS = 30;
const NOT_WHAT_WAS_ASKED: CorrectionKindName = "off-instruction";

export const BARS = {
  judged: 30,
  kept: 0.7,
  stopUnderKept: 0.5,
  correctionsAtMost: 1.2,
} as const;

export interface Period {
  from: string;
  to: string | null;
}

type Outcome = "kept" | "reverted" | "corrected" | "waiting" | "gone";

export interface JudgedCommit {
  commit: string;
  ts: string;
  text: string;
  outcome: Outcome;
  /** Set when corrected: the kind of mistake and what the user wrote. */
  correction?: { kind: string | null; message: string };
}

type KeptVerdict = "too-early" | "met" | "under-bar" | "stop";
type CorrectionsVerdict = "too-early" | "met" | "above-bar";

export interface UnaskedReport {
  project: string;
  period: Period;
  commits: JudgedCommit[];
  /** Listed without a commit, so nothing shows whether they were kept. */
  withoutCommit: number;
  judged: number;
  kept: number;
  keptVerdict: KeptVerdict;
  corrections: OpinionEffect;
  correctionsVerdict: CorrectionsVerdict;
}

/** The last time the project's agent was set to act unasked, replayed from the recorded setting changes. */
export function lastUnaskedPeriod(project: string): Period | null {
  let settings: SettingTree = {};
  let period: Period | null = null;

  for (const { ts, key, value } of settingChanges()) {
    settings = withValueAt(settings, key, value);
    const acts = actsUnasked(settings as PalSettingsData, project);
    const running = period !== null && period.to === null;
    if (acts && !running) period = { from: ts, to: null };

    if (!acts && running) period = { from: period?.from ?? ts, to: ts };
  }

  return period;
}

/** Agents write short hashes of differing length; git's shortest is seven characters. */
const shortHash = (hash: string) => hash.slice(0, 7);

/** A commit is undone while a commit that reverts it is not itself undone. */
function undoneBy(reverts: Revert[]): (commit: string) => boolean {
  const undoers = new Map<string, string[]>();

  for (const { hash, reverts: targets } of reverts)
    for (const target of targets.map(shortHash))
      undoers.set(target, [...(undoers.get(target) ?? []), shortHash(hash)]);

  const isUndone = (commit: string): boolean =>
    (undoers.get(commit) ?? []).some((undoer) => !isUndone(undoer));

  return isUndone;
}

interface Reply {
  id: string;
  ts: string;
  session: string;
}

interface Evidence {
  work: UnaskedWork[];
  replies: Reply[];
  /** Labelled messages, oldest first. */
  turns: Turn[];
  reverts: Revert[];
  /** Hashes a branch still holds; null when git could not say. */
  held: string[] | null;
}

const nextMessage = (reply: Reply, turns: Turn[]) =>
  turns.find((turn) => turn.session === reply.session && turn.ts > reply.ts);

function correctionIn(answer: Turn | undefined): JudgedCommit["correction"] {
  if (answer?.confirmed !== true) return undefined;

  return { kind: answer.correctionKind?.kind ?? null, message: answer.message };
}

/** One judgement per commit, by the reply that named it first. */
export function judgeCommits(evidence: Evidence): JudgedCommit[] {
  const { work, replies, turns, reverts } = evidence;
  const replyOf = new Map(replies.map((reply) => [reply.id, reply]));
  const isUndone = undoneBy(reverts);
  const held = evidence.held && new Set(evidence.held.map(shortHash));
  const judged = new Map<string, JudgedCommit>();

  const outcomeOf = (commit: string, answer: Turn | undefined): Outcome => {
    if (isUndone(commit)) return "reverted";

    if (correctionIn(answer)) return "corrected";

    if (held && !held.has(commit)) return "gone";

    return answer ? "kept" : "waiting";
  };

  for (const { reply: replyId, ts, text, commits } of work) {
    const reply = replyOf.get(replyId);
    if (!reply) continue;
    const answer = nextMessage(reply, turns);

    for (const commit of commits.map(shortHash)) {
      if (judged.has(commit)) continue;
      const outcome = outcomeOf(commit, answer);
      const correction = outcome === "corrected" ? correctionIn(answer) : undefined;
      judged.set(commit, {
        commit,
        ts,
        text,
        outcome,
        ...(correction && { correction }),
      });
    }
  }

  return [...judged.values()];
}

export function keptVerdictOf(kept: number, judged: number): KeptVerdict {
  if (judged < BARS.judged) return "too-early";

  if (kept < judged * BARS.stopUnderKept) return "stop";

  return kept < judged * BARS.kept ? "under-bar" : "met";
}

/** Reads only the rates: whether an opinion lowered them is not the question here. */
export function correctionsVerdictOf({
  before,
  after,
  verdict,
}: OpinionEffect): CorrectionsVerdict {
  if (verdict !== "lower" && verdict !== "not-lower") return "too-early";

  return after.per100 <= before.per100 * BARS.correctionsAtMost ? "met" : "above-bar";
}

interface ProjectReply extends Reply {
  project: string | null;
}

const repliesSince = (since: Date): ProjectReply[] =>
  replyModesSince(since)
    .map(({ id, ts, session, project }) => ({ id, ts, session: session ?? "", project }))
    .sort((a, b) => a.ts.localeCompare(b.ts));

/** A session can move between projects, so a message counts for the project of the reply it answers. */
function messagesAnswering(project: string, replies: ProjectReply[], turns: Turn[]) {
  const bySession = Map.groupBy(replies, (reply) => reply.session);

  return turns.filter(
    ({ session, ts }) =>
      bySession.get(session)?.findLast((reply) => reply.ts < ts)?.project === project
  );
}

export function unaskedReport(
  project: string,
  period: Period,
  held: string[] | null,
  now: Date = new Date()
): UnaskedReport {
  const from = new Date(period.from);
  const baseline = new Date(from.getTime() - BASELINE_DAYS * DAY_MS);
  const replies = repliesSince(baseline);
  const turns = readTurns((now.getTime() - baseline.getTime()) / DAY_MS, now);
  const end = period.to ?? now.toISOString();
  const inPeriod = replies.filter(
    (reply) => reply.project === project && reply.ts >= period.from && reply.ts <= end
  );
  const listedBy = new Set(inPeriod.map((reply) => reply.id));
  const work = unaskedWorkSince(from).filter(({ reply }) => listedBy.has(reply));
  const reverts = loggedReverts();
  const commits = judgeCommits({ work, replies: inPeriod, turns, reverts, held });
  const count = (...outcomes: Outcome[]) =>
    commits.filter(({ outcome }) => outcomes.includes(outcome)).length;
  const kept = count("kept");
  const judged = count("kept", "reverted", "corrected");
  const corrections = opinionEffect(
    NOT_WHAT_WAS_ASKED,
    from,
    messagesAnswering(project, replies, turns),
    [NOT_WHAT_WAS_ASKED],
    new Date(end)
  );

  return {
    project,
    period,
    commits,
    withoutCommit: work.filter((item) => item.commits.length === 0).length,
    judged,
    kept,
    keptVerdict: keptVerdictOf(kept, judged),
    corrections,
    correctionsVerdict: correctionsVerdictOf(corrections),
  };
}
