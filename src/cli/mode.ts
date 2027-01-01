/**
 * pal cli mode — how much PAL does on its own, and how that is going.
 *
 * Subcommands:
 *   set [level]                 See or change the level, with a slider in a terminal
 *   report [project] [--json]   How much of the unasked work the user kept
 *   powers [--days n] [--json]  Which power of the higher levels has earned to open
 */

import {
  BARS,
  type JudgedCommit,
  lastUnaskedPeriod,
  type RunTime,
  type UnaskedReport,
  unaskedReport,
} from "../context/unasked-report";
import { scopeOf } from "../progress/progress-tree";
import { readAllProjects } from "../progress/projects";
import { workDone } from "../silver/work-done";
import { backfillGit, heldCommits } from "../tools/lib/backfill/git";
import { group, leaf, UsageError } from "../tools/lib/command";
import { setLevelCommand } from "./mode-level";
import { powersCommand } from "./mode-powers";

const TEXT_SHOWN = 100;

const percent = (share: number) => `${Math.round(share * 100)}%`;
const minute = (ts: string) => ts.slice(0, 16).replace("T", " ");
const oneLine = (text: string) => text.replace(/\s+/g, " ").slice(0, TEXT_SHOWN);

function repoOf(project: string): string | null {
  const known = readAllProjects().find(({ name }) => name === project);
  if (!known) throw new UsageError(`no project is named ${project}`);

  return known.path ?? null;
}

/** Commits reach the event log only when something collects them, so a revert is read in first. */
function commitsHeldNow(repo: string, since: string): string[] | null {
  backfillGit([repo], new Set(workDone().map(({ id }) => id)), since);

  return heldCommits(repo);
}

export function reportFor(project: string, now: Date = new Date()): UnaskedReport | null {
  const repo = repoOf(project);
  const period = lastUnaskedPeriod(project);
  if (!period) return null;
  const held = repo ? commitsHeldNow(repo, period.from) : null;

  return unaskedReport(project, period, held, now);
}

function outcomeCounts(commits: JudgedCommit[]) {
  return (outcome: JudgedCommit["outcome"]) =>
    commits.filter((commit) => commit.outcome === outcome).length;
}

function keptLine({ kept, judged, commits }: UnaskedReport): string {
  if (judged === 0) return "Kept: no unasked commit is judged yet";
  const count = outcomeCounts(commits);

  return `Kept: ${kept} of ${judged} unasked commits (${percent(kept / judged)}), ${count("reverted")} reverted, ${count("corrected")} corrected in your next message`;
}

function leftOutLine({ commits, withoutCommit }: UnaskedReport): string {
  const count = outcomeCounts(commits);

  return `Left out: ${count("waiting")} waiting for your next message, ${count("unread")} answered by a message PAL did not label, ${count("gone")} no longer on any branch, ${withoutCommit} listed without a commit`;
}

function correctionsLine({ corrections: { before, after } }: UnaskedReport): string {
  return `Corrected for not doing what you asked, per 100 messages: ${before.per100} before (${before.count} in ${before.turns}), ${after.per100} since (${after.count} in ${after.turns})`;
}

function unusedShare({ runs, plannedMinutes, unusedMinutes, neverDone }: RunTime) {
  const leftOut = neverDone > 0 ? [`${neverDone} never marked done`] : [];

  if (runs === 0) return ["no finished run yet", ...leftOut].join(", ");
  const facts = [
    `${unusedMinutes} of ${plannedMinutes} min`,
    `${runs} ${runs === 1 ? "run" : "runs"}`,
    ...leftOut,
  ];

  return `${percent(unusedMinutes / plannedMinutes)} (${facts.join(", ")})`;
}

function unusedLine({ listOnlyRuns, pickingRuns }: UnaskedReport): string {
  return `Unattended time left unused, approved list only: ${unusedShare(listOnlyRuns)}; own tasks after it: ${unusedShare(pickingRuns)}`;
}

const KEPT_VERDICTS: Record<UnaskedReport["keptVerdict"], string> = {
  "too-early": "too early",
  met: "met",
  "under-bar": "not met",
  stop: `not met, and under ${percent(BARS.stopUnderKept)}, where proactive mode is dropped`,
};

const CORRECTIONS_VERDICTS: Record<UnaskedReport["correctionsVerdict"], string> = {
  "too-early": "too early, there are too few messages or corrections to compare",
  met: "met",
  "above-bar": "not met",
};

const UNUSED_VERDICTS: Record<UnaskedReport["unusedVerdict"], string> = {
  "too-early": "too early",
  met: "met",
  "above-bar": "not met",
};

function rejectionLines({ ts, commit, outcome, text, correction }: JudgedCommit) {
  const head = `  ${minute(ts)}  ${commit}  ${outcome}`;

  if (!correction) return [`${head}  ${oneLine(text)}`];

  return [
    `${head} (${correction.kind ?? "no kind"})  ${oneLine(text)}`,
    `    you: ${oneLine(correction.message)}`,
  ];
}

function rejectedLines({ commits }: UnaskedReport): string[] {
  const rejected = commits.filter(
    ({ outcome }) => outcome === "reverted" || outcome === "corrected"
  );
  if (rejected.length === 0) return [];

  return ["Rejected:", ...rejected.flatMap(rejectionLines)];
}

export function formatReport(report: UnaskedReport): string[] {
  const { project, period, judged } = report;
  const { runs } = report.pickingRuns;
  const until = period.to ? ` until ${minute(period.to)}` : "";
  const missing = judged < BARS.judged ? `, ${judged} of ${BARS.judged} commits` : "";
  const missingRuns = runs < BARS.runs ? `, ${runs} of ${BARS.runs} runs` : "";

  return [
    `${project}: proactive since ${minute(period.from)}${until} (UTC)`,
    keptLine(report),
    leftOutLine(report),
    correctionsLine(report),
    unusedLine(report),
    `Bar 1, at least ${percent(BARS.kept)} kept: ${KEPT_VERDICTS[report.keptVerdict]}${missing}`,
    `Bar 2, those corrections at most ${percent(BARS.correctionsAtMost - 1)} up: ${CORRECTIONS_VERDICTS[report.correctionsVerdict]}`,
    `Bar 3, under ${percent(BARS.unusedUnder)} unused with own tasks: ${UNUSED_VERDICTS[report.unusedVerdict]}${missingRuns}`,
    ...rejectedLines(report),
  ];
}

function printReport(project: string, json: boolean): number {
  const report = reportFor(project);
  const lines = report
    ? formatReport(report)
    : [
        `${project} was never set to proactive. To do it: pal cli mode set proactive --project ${project}`,
      ];
  console.log(json ? JSON.stringify(report, null, 2) : lines.join("\n"));

  return 0;
}

export const modeCommand = group({
  summary: "How much PAL does on its own, per project, and how that is going",
  fallback: "set",
  commands: {
    set: setLevelCommand,
    report: leaf({
      summary: "How much of the work done without being asked you kept",
      args: "[project]",
      details:
        'Counts the commits that replies list under "Done without being asked" since the project was set to proactive (default: the project of this folder). A commit counts as rejected when it is reverted or when your next message in that session corrects the reply, whatever the correction is about; its kind and your words are printed, so you can judge it. It counts as kept once you wrote again without correcting.\n\nNot counted: commits you have not answered yet, commits you answered with a message PAL does not label (longer than 500 characters, or in paragraphs), commits no branch holds any more, and items listed without a commit. Many commits that no branch holds can mean that work was dropped, so look at them. A revert is recognised by the message git writes for it.\n\nUnused time is the approved time that was left when an unattended run was marked done, over the runs of an hour or more since 30 days before the switch. Runs that were never marked done, because you ended them, the agent crashed or it gave up, are only counted. It says how long a run worked, not whether the work was worth it: that is bar 1.',
      options: {
        json: { type: "boolean", description: "Machine-readable output" },
      },
      run: ({ positionals: [project = scopeOf(process.cwd())], values }) =>
        printReport(project, values.json === true),
    }),
    powers: powersCommand,
  },
});
