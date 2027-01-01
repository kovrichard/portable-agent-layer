/**
 * Whether the user keeps what the agent did without being asked in a project,
 * whether being corrected for not doing what was asked became more common, and
 * how much of an unattended run's time is left unused. The bars were set before
 * the first project was switched to proactive.
 */

import { type SettingTree, withValueAt } from "../core/setting-path";
import type { PalSettingsData } from "../core/settings";
import { readTurns, type Turn } from "../opinions/adaptation-turns";
import type { CorrectionKindName } from "../opinions/correction-kind";
import { type OpinionEffect, opinionEffect } from "../opinions/correction-rates";
import type { Reaction } from "../opinions/interaction-reaction";
import { type UnattendedRun, unattendedRunsSince } from "../silver/deadline-runs";
import { replyModesSince } from "../silver/reply-modes";
import { loggedReverts, type Revert } from "../silver/reverts";
import { settingChanges } from "../silver/setting-changes";
import { measuredTurns } from "../silver/turns";
import { type UnaskedWork, unaskedWorkSince } from "../silver/unasked-work";
import { actsUnasked } from "./mode";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const BASELINE_DAYS = 30;
const NOT_WHAT_WAS_ASKED: CorrectionKindName = "off-instruction";
/** The 57% unused that set the bar was measured on runs this long. */
const RUN_MINUTES_AT_LEAST = 60;

export const BARS = {
  judged: 30,
  kept: 0.7,
  stopUnderKept: 0.5,
  correctionsAtMost: 1.2,
  runs: 8,
  unusedUnder: 0.25,
} as const;

export interface Period {
  from: string;
  to: string | null;
}

interface Answer {
  /** Unread: the user did write, but PAL labels no message that long, that short or in paragraphs. */
  outcome: "kept" | "corrected" | "waiting" | "unread";
  /** Set when corrected: the kind of mistake and what the user wrote. */
  correction?: { kind: string | null; message: string };
}

type Outcome = Answer["outcome"] | "reverted" | "gone";

export interface JudgedCommit extends Omit<Answer, "outcome"> {
  commit: string;
  ts: string;
  text: string;
  outcome: Outcome;
}

type KeptVerdict = "too-early" | "met" | "under-bar" | "stop";
type CorrectionsVerdict = "too-early" | "met" | "above-bar";
type UnusedVerdict = "too-early" | "met" | "above-bar";

/** Over the runs that were marked done. */
export interface RunTime {
  runs: number;
  plannedMinutes: number;
  unusedMinutes: number;
  /** Past their deadline and never marked done: the agent crashed or gave up, or the user ended them. */
  neverDone: number;
}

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
  /** Unattended runs that did only the approved list, from 30 days before the switch on. */
  listOnlyRuns: RunTime;
  /** Unattended runs that went on with tasks they picked themselves. */
  pickingRuns: RunTime;
  unusedVerdict: UnusedVerdict;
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

/** What the user wrote, with what PAL's code rules read in it at once. */
interface Message {
  ts: string;
  session: string;
  reaction: Reaction | null;
}

interface Evidence {
  work: UnaskedWork[];
  replies: Reply[];
  /** Every message of the user, oldest first. */
  messages: Message[];
  /** The messages a model labelled. */
  turns: Turn[];
  reverts: Revert[];
  /** Hashes a branch still holds; null when git could not say. */
  held: string[] | null;
}

/** A message and its label carry the times two hooks took, seconds apart. */
const SAME_MESSAGE_MS = 10_000;

const isLabelOf = (message: Message, { session, ts }: Turn) =>
  session === message.session &&
  Math.abs(Date.parse(ts) - Date.parse(message.ts)) <= SAME_MESSAGE_MS;

const agrees = ({ reaction }: Message) =>
  reaction === "approved" || reaction === "go-ahead";

/**
 * A correction counts without its second check, which drops a few complaints
 * about unasked work (2026-12-31: 25 of 28 labelled, 21 confirmed).
 */
function answerTo(reply: Reply, { messages, turns }: Evidence): Answer {
  const next = messages.find((m) => m.session === reply.session && m.ts > reply.ts);
  if (!next) return { outcome: "waiting" };
  const label = turns.find((turn) => isLabelOf(next, turn));
  if (!label) return { outcome: agrees(next) ? "kept" : "unread" };

  if (label.reaction !== "corrected") return { outcome: "kept" };
  const kind = label.correctionKind?.kind ?? null;

  return { outcome: "corrected", correction: { kind, message: label.message } };
}

/** One judgement per commit, by the reply that named it first. */
export function judgeCommits(evidence: Evidence): JudgedCommit[] {
  const { work, replies, reverts } = evidence;
  const replyOf = new Map(replies.map((reply) => [reply.id, reply]));
  const isUndone = undoneBy(reverts);
  const held = evidence.held && new Set(evidence.held.map(shortHash));
  const judged = new Map<string, JudgedCommit>();

  const judgementOf = (commit: string, answer: Answer): Pick<JudgedCommit, "outcome"> => {
    if (isUndone(commit)) return { outcome: "reverted" };

    if (answer.outcome === "corrected") return answer;

    return held && !held.has(commit) ? { outcome: "gone" } : answer;
  };

  for (const { reply: replyId, ts, text, commits } of work) {
    const reply = replyOf.get(replyId);
    if (!reply) continue;
    const answer = answerTo(reply, evidence);

    for (const commit of commits.map(shortHash)) {
      if (!judged.has(commit))
        judged.set(commit, { commit, ts, text, ...judgementOf(commit, answer) });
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

export function unusedVerdictOf({
  runs,
  plannedMinutes,
  unusedMinutes,
}: RunTime): UnusedVerdict {
  if (runs < BARS.runs) return "too-early";

  return unusedMinutes < plannedMinutes * BARS.unusedUnder ? "met" : "above-bar";
}

const isPastDeadline = ({ startedAt, plannedMinutes }: UnattendedRun, now: Date) =>
  Date.parse(startedAt) + plannedMinutes * MINUTE_MS < now.getTime();

function runTimeOf(runs: UnattendedRun[], now: Date): RunTime {
  const done = runs.filter((run) => run.unusedMinutes !== null);
  const neverDone = runs.filter(
    (run) => run.unusedMinutes === null && isPastDeadline(run, now)
  );
  const total = (minutes: (run: UnattendedRun) => number | null) =>
    done.reduce((sum, run) => sum + (minutes(run) ?? 0), 0);

  return {
    runs: done.length,
    plannedMinutes: total((run) => run.plannedMinutes),
    unusedMinutes: total((run) => run.unusedMinutes),
    neverDone: neverDone.length,
  };
}

function unattendedTime(
  project: string,
  since: Date,
  end: string,
  now: Date
): Pick<UnaskedReport, "listOnlyRuns" | "pickingRuns" | "unusedVerdict"> {
  const runs = unattendedRunsSince(project, since).filter(
    (run) => run.plannedMinutes >= RUN_MINUTES_AT_LEAST && run.startedAt <= end
  );
  const pickingRuns = runTimeOf(
    runs.filter((run) => run.picksTasks),
    now
  );

  return {
    listOnlyRuns: runTimeOf(
      runs.filter((run) => !run.picksTasks),
      now
    ),
    pickingRuns,
    unusedVerdict: unusedVerdictOf(pickingRuns),
  };
}

interface ProjectReply extends Reply {
  project: string | null;
}

const repliesSince = (since: Date): ProjectReply[] =>
  replyModesSince(since)
    .map(({ id, ts, session, project }) => ({ id, ts, session: session ?? "", project }))
    .sort((a, b) => a.ts.localeCompare(b.ts));

const messagesSince = (since: Date): Message[] =>
  measuredTurns(since)
    .map(({ ts, session, reaction }) => ({
      ts,
      session: session ?? "",
      reaction: reaction as Reaction | null,
    }))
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
  const commits = judgeCommits({
    work,
    replies: inPeriod,
    messages: messagesSince(from),
    turns,
    reverts: loggedReverts(),
    held,
  });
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
    ...unattendedTime(project, baseline, end, now),
  };
}
