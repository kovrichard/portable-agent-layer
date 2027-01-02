/**
 * A run with a deadline, kept per scope (a registered project, or the folder).
 * A timebox ends work at the deadline; an unattended run also means nobody is
 * there to answer until then. The hooks read this file; `pal cli timebox` and
 * `pal cli unattended` write it.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ensureDir, paths } from "../core/paths";
import { UNASKED_HEADING } from "../core/unasked-section";
import { localHourMinute, localMinuteOfDay } from "../core/wall-clock";

export type RunKind = "timebox" | "unattended" | "minimum";

interface RunLogEntry {
  at: string;
  entry: string;
  /** Its number in the run's list: tasks first, fallbacks after them, then what the run picked itself. */
  task?: number;
}

export interface MinimumRound {
  at: string;
  scores: string;
  weakest: string;
  did: string;
  /** What a model that did not do the work made of it; its scores count instead of the agent's. */
  reader?: { scores: string; findings: string };
}

export interface Run {
  kind: RunKind;
  scope: string;
  startedAt: string;
  until: string;
  task: string | null;
  report: string | null;
  tasks: string[];
  fallbacks: string[];
  rules: string[];
  log: RunLogEntry[];
  done: boolean;
  stopBlocks: number;
  estimateMinutes?: number | null;
  sessions?: string[];
  /** Fixed at the start, so the run keeps the rules the user approved when the mode changes under it. */
  picksTasks?: boolean;
  /** How many subagents may run at the same time; absent when none may. */
  subagents?: number;
  /** Why the run was marked done before its deadline. */
  doneEarly?: string;
  goal?: string;
  bar?: string[];
  rounds?: MinimumRound[];
  roundsAtLastBlock?: number;
  /** Set at the start when a minimum run goes on past its floor while a target is missed. */
  latestEnd?: string;
  /** Counted when a check starts, so one that is cut off is paid for only once more. */
  readerChecks?: number;
  /** Why no fresh reader can score this run; its own scores then decide. */
  readerOff?: string;
}

const MINUTE_MS = 60_000;
const DAY_MINUTES = 1440;
const FORGOTTEN_AFTER_MS = 12 * 60 * MINUTE_MS;

const APPROVED_TASKS_ONLY = [
  "Do only the approved tasks, then the fallbacks. Anything else goes in the report as a suggestion.",
];

export const PICKS_TASKS_RULES = [
  "Do the approved tasks, then the fallbacks. With time left after those, pick your own until the deadline: the project's open tickets first, then its saved ideas. Take one you can finish alone before the deadline, that needs no decision from the user, costs nothing and can be fully undone. Skip one that another branch or session is already on.",
  `Give each task you pick a new branch of its own from the branch pull requests go to, never merge it, and log why you picked it, under the next free task number. Give these tasks their own list in the report, and list their commits under "${UNASKED_HEADING}" in your first reply once the user is back.`,
];

/** What the agenda has to say, because nowhere else does the user see these tasks beforehand. */
export const PICKS_TASKS_IN_AGENDA =
  "Say in the agenda: after the fallbacks the run picks its own tasks until the deadline, each on its own branch, never merged. Name the first three it would take; they need no answer. Pass each one the user strikes to `start` as a --rule, or log it when the run is already on. When the user named no task at all, open tickets that say when they are done make a clear agenda; each one still counts as a task the run picked, with a branch of its own.";

const TELL_THE_AGENDA =
  "The run is on. Before the first task, write the agenda to the user in one short message, because they may still be there to object: the tasks, the fallbacks, when the run ends and where the report goes.";

/** What `start` asks for: agents that only read it in the skill began the work without a word. */
export function agendaRequest(picksTasks = false): string {
  return picksTasks ? `${TELL_THE_AGENDA} ${PICKS_TASKS_IN_AGENDA}` : TELL_THE_AGENDA;
}

function processRule(subagents: number): string {
  if (subagents === 0) return "One heavy process at a time. No subagents or workflows.";

  return `Up to ${subagents} subagent${subagents === 1 ? "" : "s"} at a time, each in its own worktree (isolation: "worktree"); only a read-only type may share yours. No workflows. One heavy process (full suite, mutation test, build) at a time across you and all of them. Review and test each result yourself before you count it as done.`;
}

const defaultRules = (tasks: string[], subagents = 0) => [
  "Nobody can answer until the deadline: never ask. Decide, log the decision and why with `pal cli unattended log`, and list open questions in the report.",
  "Before listing a question, search the project's notes and earlier sessions for an answer.",
  ...tasks,
  "Never delete, push, deploy or publish anything other than the report.",
  processRule(subagents),
  "Verify each step as you would with the user present, and log it when it lands.",
  'Log when you start a task and when it is finished, both with its number: `pal cli unattended log --task <n> "…"`.',
];

export const DEFAULT_UNATTENDED_RULES = defaultRules(APPROVED_TASKS_ONLY);

export const GIT_RULE =
  "Work on a branch, one logical step per commit, staging only your own changes. Never push.";

/** The default rules, plus the commit rule when the work happens in a git repository. */
export function unattendedRules(
  inGitRepo: boolean,
  extra: string[] = [],
  picksTasks = false,
  subagents = 0
): string[] {
  const rules = defaultRules(
    picksTasks ? PICKS_TASKS_RULES : APPROVED_TASKS_ONLY,
    subagents
  );

  return [...rules, ...(inGitRepo ? [GIT_RULE] : []), ...extra];
}

function runDir(): string {
  return ensureDir(resolve(paths.cache(), "run-mode"));
}

function runFile(scope: string, extension = "json"): string {
  const key = createHash("sha1").update(scope).digest("hex").slice(0, 16);

  return resolve(runDir(), `${key}.${extension}`);
}

export const MAX_SUBAGENTS = 4;

/** One file per subagent the run may have going at the same time, there while the slot is taken. */
export function subagentSlots(scope: string, count = MAX_SUBAGENTS): string[] {
  return Array.from({ length: count }, (_, i) => runFile(scope, `subagent-${i + 1}`));
}

function parseRun(file: string): Run | null {
  try {
    return JSON.parse(readFileSync(file, "utf-8")) as Run;
  } catch {
    return null;
  }
}

function isForgotten(run: Run, now: Date): boolean {
  return now.getTime() - Date.parse(run.until) > FORGOTTEN_AFTER_MS;
}

/** The scope's run, or null when there is none or it ended long enough ago to be forgotten. */
export function readRun(scope: string, now: Date = new Date()): Run | null {
  const file = runFile(scope);
  if (!existsSync(file)) return null;
  const run = parseRun(file);

  return run && !isForgotten(run, now) ? run : null;
}

export function writeRun(run: Run): void {
  writeFileSync(runFile(run.scope), `${JSON.stringify(run, null, 2)}\n`);
}

export function clearRun(scope: string): boolean {
  for (const slot of subagentSlots(scope)) rmSync(slot, { force: true });
  const file = runFile(scope);
  if (!existsSync(file)) return false;
  rmSync(file);

  return true;
}

export function isOver(run: Run, now: Date = new Date()): boolean {
  return now.getTime() >= Date.parse(run.until);
}

function parseDuration(text: string): number | null {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text.trim());
  if (!m) return null;
  const [, h = "0", min = "0", s = "0"] = m;
  const ms = (Number(h) * 3600 + Number(min) * 60 + Number(s)) * 1000;

  return ms > 0 ? ms : null;
}

/** `30m`, `2h` or `1h30m` as whole minutes, at least one. */
export function estimateMinutesFrom(text: string): number {
  const ms = parseDuration(text);
  if (ms === null) throw new Error(`Not a duration: "${text}". Use 15m, 2h or 1h30m.`);

  return Math.max(1, Math.round(ms / MINUTE_MS));
}

function nextLocalTime(text: string, now: Date): Date | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [hour, minute] = [Number(m[1]), Number(m[2])];
  if (hour > 23 || minute > 59) return null;
  const target = hour * 60 + minute;
  const ahead =
    (target - localMinuteOfDay(now) + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES;
  const minuteStart = now.getTime() - (now.getTime() % MINUTE_MS);

  return new Date(minuteStart + ahead * MINUTE_MS);
}

/** `--for 15m` / `1h30m`, or `--until 18:00` (the next such local time) or an ISO time. */
export function deadlineFrom(
  spec: { for?: string; until?: string },
  now: Date = new Date()
): Date {
  if (spec.for !== undefined) {
    const ms = parseDuration(spec.for);
    if (ms === null)
      throw new Error(`Not a duration: "${spec.for}". Use 15m, 2h or 1h30m.`);

    return new Date(now.getTime() + ms);
  }

  if (spec.until !== undefined) {
    const at = nextLocalTime(spec.until, now) ?? new Date(spec.until);
    if (Number.isNaN(at.getTime()) || at <= now)
      throw new Error(`Not a future time: "${spec.until}". Use HH:MM or an ISO time.`);

    return at;
  }

  throw new Error("Give --for <duration> or --until <HH:MM>.");
}

export function newRun(fields: {
  kind: RunKind;
  scope: string;
  until: Date;
  now?: Date;
  task?: string | null;
  report?: string | null;
  tasks?: string[];
  fallbacks?: string[];
  rules?: string[];
  estimateMinutes?: number | null;
  picksTasks?: boolean;
  subagents?: number;
  goal?: string;
  bar?: string[];
  latestEnd?: Date;
}): Run {
  return {
    ...(fields.subagents ? { subagents: fields.subagents } : {}),
    ...(fields.latestEnd ? { latestEnd: fields.latestEnd.toISOString() } : {}),
    ...(fields.estimateMinutes ? { estimateMinutes: fields.estimateMinutes } : {}),
    ...(fields.picksTasks ? { picksTasks: true } : {}),
    ...(fields.kind === "minimum"
      ? {
          goal: fields.goal ?? "",
          bar: fields.bar ?? [],
          rounds: [],
          roundsAtLastBlock: 0,
        }
      : {}),
    kind: fields.kind,
    scope: fields.scope,
    startedAt: (fields.now ?? new Date()).toISOString(),
    until: fields.until.toISOString(),
    task: fields.task ?? null,
    report: fields.report ?? null,
    tasks: fields.tasks ?? [],
    fallbacks: fields.fallbacks ?? [],
    rules: fields.rules ?? [],
    log: [],
    done: false,
    stopBlocks: 0,
  };
}

export function untilLabel(run: Run): string {
  return localHourMinute(new Date(run.until));
}

/** Twice the floor, so a target that is never reached costs at most as much again. */
export const latestEndFor = (start: Date, floor: Date): Date =>
  new Date(2 * floor.getTime() - start.getTime());

export const latestEndLabel = (run: Run): string =>
  localHourMinute(new Date(run.latestEnd ?? run.until));

export function minutesLeft(run: Run, now: Date = new Date()): number {
  return Math.max(0, Math.ceil((Date.parse(run.until) - now.getTime()) / MINUTE_MS));
}

export function numbered(items: string[], after = 0): string[] {
  return items.map((item, i) => `  ${after + i + 1}. ${item}`);
}

/** The highest number `--task` takes: the last one listed, or the next free one when the run picks its own tasks. */
export function highestTaskNumber(run: Run): number {
  const listed = run.tasks.length + run.fallbacks.length;

  if (!run.picksTasks) return listed;

  return Math.max(listed, ...run.log.map(({ task }) => task ?? 0)) + 1;
}

function logLines(run: Run): string[] {
  return run.log.map(({ at, entry, task }) => {
    const about = task ? `[${task}] ` : "";

    return `  - ${localHourMinute(new Date(at))} ${about}${entry}`;
  });
}

const RUN_NAMES: Record<RunKind, string> = {
  timebox: "Time box",
  unattended: "Unattended",
  minimum: "Minimum run",
};

function timeLine(run: Run, now: Date): string {
  const name = RUN_NAMES[run.kind];

  if (run.kind === "minimum")
    return isOver(run, now)
      ? `${name}: floor reached at ${untilLabel(run)}.`
      : `${name}: floor at ${untilLabel(run)} (${minutesLeft(run, now)} min left).`;

  return isOver(run, now)
    ? `${name} ended at ${untilLabel(run)}.`
    : `${name} until ${untilLabel(run)} (${minutesLeft(run, now)} min left).`;
}

function roundLine(round: MinimumRound): string {
  const reader = round.reader ? `; fresh reader: ${round.reader.findings}` : "";

  return `${localHourMinute(new Date(round.at))} scores: ${round.scores}; weakest: ${round.weakest}; did: ${round.did}${reader}`;
}

function minimumLines(run: Run): string[] {
  const lines: string[] = [];

  if (run.latestEnd)
    lines.push(
      `After the floor it goes on while a score is under its target, until ${latestEndLabel(run)} at the latest. A round logged then that says every target is reached is checked by a fresh reader PAL starts, at most twice, and the reader's scores decide. Give that command 5 minutes.`
    );

  if (run.goal) lines.push(`Goal: ${run.goal}`);

  if (run.bar?.length) lines.push("Bar:", ...numbered(run.bar));

  if (run.rounds?.length)
    lines.push("Rounds:", ...run.rounds.map((r) => `  - ${roundLine(r)}`));

  return lines;
}

/** What the run has logged so far, one line an entry, oldest first. */
export function runHistory(run: Run): string[] {
  return [...(run.rounds ?? []).map((r) => `  - ${roundLine(r)}`), ...logLines(run)];
}

/** The run without what it has logged: what it is for, its rules and its tasks. */
export function describeOrders(run: Run, now: Date = new Date()): string {
  return describeRun({ ...run, log: [], rounds: [] }, now);
}

/** The whole run as text: what `status` prints. */
export function describeRun(run: Run, now: Date = new Date()): string {
  const lines = [timeLine(run, now), ...minimumLines(run)];

  if (run.task) lines.push(`Task: ${run.task}`);

  if (run.estimateMinutes) lines.push(`Estimated: ${run.estimateMinutes} min`);

  if (run.report) lines.push(`Report: ${run.report}`);

  if (run.subagents) lines.push(`Subagents: up to ${run.subagents} at a time`);

  if (run.rules.length) lines.push("Rules:", ...numbered(run.rules));

  if (run.tasks.length) lines.push("Tasks, in order:", ...numbered(run.tasks));

  if (run.fallbacks.length)
    lines.push("Fallbacks:", ...numbered(run.fallbacks, run.tasks.length));

  if (run.log.length) lines.push("Log:", ...logLines(run));

  if (run.done) lines.push("Marked done.");

  return lines.join("\n");
}
