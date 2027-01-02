/**
 * pal cli timebox / unattended / minimum — start, inspect and end a run with a
 * deadline or a floor for the current project or folder. The hooks enforce it.
 */

import { runPassesFloor, runPicksTasks } from "../context/mode";
import { logDeadlineRun, logRunStarted } from "../safety/deadline-events";
import { logMinimum } from "../safety/minimum-events";
import { endedLine, firstPassRequest } from "../safety/minimum-prompt";
import { targetProblem } from "../safety/minimum-targets";
import { recordRunEstimate } from "../safety/run-estimates";
import {
  agendaRequest,
  clearRun,
  deadlineFrom,
  describeRun,
  estimateMinutesFrom,
  highestTaskNumber,
  isOver,
  latestEndFor,
  MAX_SUBAGENTS,
  minutesLeft,
  newRun,
  numbered,
  PICKS_TASKS_IN_AGENDA,
  type Run,
  type RunKind,
  readRun,
  unattendedRules,
  untilLabel,
  writeRun,
} from "../safety/run-mode";
import { usualRunLength } from "../safety/usual-run-length";
import { group, leaf, UsageError } from "../tools/lib/command";
import { gatherRunStats } from "../tools/lib/run-stats";
import { isInGitRepo } from "../usage/session-events";
import { minimumRound } from "./minimum-round";
import {
  currentScope,
  noRun,
  refuseFor,
  required,
  runOf,
  withCurrentSession,
} from "./run-common";

const FOR = {
  type: "string",
  value: "<duration>",
  description: "How long, e.g. 15m, 2h or 1h30m",
} as const;
const UNTIL = {
  type: "string",
  value: "<HH:MM>",
  description: "Local time it ends (the next one), or an ISO time",
} as const;
const REPORT = {
  type: "string",
  value: "<path|url>",
  description:
    "Where the report goes; edits to a local path still run after the deadline",
} as const;

function deadline(values: { for?: string; until?: string }): Date {
  try {
    return deadlineFrom(values);
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
}

function refuseIfRunning(): void {
  const run = readRun(currentScope());
  if (run)
    throw new UsageError(
      `A ${run.kind} run until ${untilLabel(run)} is already on here; end it first`
    );
}

function printStatus(kind: RunKind): number {
  const run = runOf(kind);
  if (!run) return noRun(kind);
  console.log(describeRun(run));

  return 0;
}

function statsUntil(run: Run, at: Date) {
  const window = {
    scope: run.scope,
    startedAt: run.startedAt,
    finishedAt: at.toISOString(),
    sessions: run.sessions ?? [],
  };

  return gatherRunStats(window, process.cwd());
}

function recordFinished(run: Run): void {
  const finishedAt = new Date();
  recordRunEstimate(run, finishedAt, statsUntil(run, finishedAt));
}

function recordIfEndedUnfinished(run: Run): void {
  if (run.kind === "unattended" && !run.done)
    recordRunEstimate(run, null, statsUntil(run, new Date()));
}

function endRun(kind: RunKind): number {
  const run = runOf(kind);
  if (!run) return noRun(kind);
  recordIfEndedUnfinished(run);
  logDeadlineRun("ended", run);
  clearRun(run.scope);
  console.log(`Ended the ${kind} run that was due at ${untilLabel(run)}.`);

  return 0;
}

function startTimebox(values: {
  for?: string;
  until?: string;
  task?: string;
  report?: string;
}): number {
  refuseIfRunning();
  const run = newRun({
    kind: "timebox",
    scope: currentScope(),
    until: deadline(values),
    task: values.task,
    report: values.report,
  });
  writeRun(run);
  logRunStarted(run);
  console.log(
    `Time box set: ends at ${untilLabel(run)}. After that only \`pal cli\` and report edits run.`
  );

  return 0;
}

function estimate(text: string | undefined): number {
  if (text === undefined)
    throw new UsageError(
      "give how long the tasks and fallbacks will take with --estimate"
    );

  try {
    return estimateMinutesFrom(text);
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
}

function subagentLimit(text: string | undefined): number {
  if (text === undefined) return 0;
  const limit = /^\d$/.test(text) ? Number(text) : 0;
  if (limit < 1 || limit > MAX_SUBAGENTS)
    throw new UsageError(
      `--subagents takes a whole number from 1 to ${MAX_SUBAGENTS}, not "${text}"; leave it out to allow none`
    );

  return limit;
}

/** Outside git nothing undoes a task the user did not approve, so a run there picks none. */
function rulesHere(
  extra?: string[],
  subagents = 0
): { picksTasks: boolean; rules: string[] } {
  const cwd = process.cwd();
  const inGitRepo = isInGitRepo(cwd);
  const picksTasks = inGitRepo && runPicksTasks(cwd);

  return { picksTasks, rules: unattendedRules(inGitRepo, extra, picksTasks, subagents) };
}

function printRules(): number {
  const { picksTasks, rules } = rulesHere();
  console.log(["Rules of an unattended run here:", ...numbered(rules)].join("\n"));

  if (picksTasks) console.log(PICKS_TASKS_IN_AGENDA);

  return 0;
}

function startUnattended(values: {
  until?: string;
  for?: string;
  estimate?: string;
  task?: string[];
  fallback?: string[];
  rule?: string[];
  subagents?: string;
  report?: string;
}): number {
  refuseIfRunning();

  if (!values.task?.length) throw new UsageError("give each approved task with --task");
  const subagents = subagentLimit(values.subagents);
  const run = newRun({
    kind: "unattended",
    scope: currentScope(),
    until: deadline(values),
    estimateMinutes: estimate(values.estimate),
    report: values.report,
    tasks: values.task,
    fallbacks: values.fallback ?? [],
    subagents,
    ...rulesHere(values.rule, subagents),
  });
  clearRun(run.scope);
  writeRun(withCurrentSession(run));
  logRunStarted(run);
  console.log(describeRun(run));
  const usual = usualRunLength(run.scope);

  if (usual) console.log(usual);

  console.log(agendaRequest(run.picksTasks));

  return 0;
}

function taskNumber(text: string | undefined, run: Run): { task?: number } {
  if (text === undefined) return {};
  const highest = highestTaskNumber(run);
  const task = /^\d+$/.test(text) ? Number(text) : 0;
  if (task < 1 || task > highest)
    throw new UsageError(
      `--task takes the number of a task in \`pal cli unattended status\`, 1 to ${highest}, not "${text}"`
    );

  return { task };
}

function logEntry(text: string, taskText?: string): number {
  const found = runOf("unattended");
  if (!found) return noRun("unattended");
  const run = withCurrentSession(found);
  const now = new Date();
  const entry = { at: now.toISOString(), entry: text, ...taskNumber(taskText, run) };
  const logged = { ...run, log: [...run.log, entry] };
  writeRun(logged);
  logDeadlineRun("logged", logged, now, { entry: text });
  console.log(`Logged (${logged.log.length} entries).`);

  return 0;
}

function refuseUnexplainedEarlyDone(run: Run, why: string | undefined): void {
  if (!run.picksTasks || run.done || isOver(run) || why) return;

  throw new UsageError(
    `${minutesLeft(run)} min are left: take the next task the run's rules allow. When nothing is left that you can finish alone, say why with --early "<why>"`
  );
}

function markDone(values: { early?: string }): number {
  const found = runOf("unattended");
  if (!found) return noRun("unattended");
  const why = values.early?.trim();
  refuseUnexplainedEarlyDone(found, why);
  const run = { ...withCurrentSession(found), ...(why && { doneEarly: why }) };
  if (!run.done) recordFinished(run);
  const finished = { ...run, done: true };
  writeRun(finished);
  logDeadlineRun("done", finished, new Date(), why ? { early: why } : undefined);
  console.log("Marked done: the agent may stop. The run ends when the user is back.");

  return 0;
}

function startMinimum(values: {
  for?: string;
  until?: string;
  goal?: string;
  bar?: string[];
}): number {
  refuseIfRunning();

  if (!values.goal?.trim()) throw new UsageError("give what the run is for with --goal");

  if (!values.bar?.length)
    throw new UsageError('give each bar dimension with --bar "<dim: n/10, how checked>"');
  const passesFloor = runPassesFloor(process.cwd());

  if (passesFloor) refuseFor(targetProblem(values.bar));
  const now = new Date();
  const until = deadline(values);
  const run = newRun({
    kind: "minimum",
    scope: currentScope(),
    until,
    now,
    goal: values.goal,
    bar: values.bar,
    latestEnd: passesFloor ? latestEndFor(now, until) : undefined,
  });
  writeRun(withCurrentSession(run));
  logMinimum("started", run, now, { content: { goal: run.goal, bar: run.bar } });
  console.log(`${describeRun(run, now)}\n${firstPassRequest(run)}`);

  return 0;
}

function endMinimum(values: { why?: string }): number {
  const why = values.why === undefined ? undefined : required(values.why, "--why");
  const run = runOf("minimum");
  if (!run) return noRun("minimum");
  const now = new Date();
  const early = !isOver(run, now);
  logMinimum("ended", run, now, { early, ...(why && { content: { why } }) });
  clearRun(run.scope);
  console.log(endedLine(run, early));

  return 0;
}

export const minimumCommand = group({
  summary:
    "Keep working at least until a floor time, improving the weakest part each pass",
  details:
    'Example:\n  pal cli minimum start --for 30m --goal "…" --bar "clarity: 9/10, reread against the brief"\n\nBefore the floor, a stop is sent back with the goal, the bar, the last round\'s weakest point and a rotating lens (fresh-context critic, skeptic, simplify, …). Questions and the agent\'s own end are refused, so only you can end it early. In a project set to proactive, the run goes on after the floor while a score is under its target, for at most as long again; your next message ends it. When the agent says every target is reached, a fresh reader scores a copy of the work, at most twice, and its scores decide.',
  commands: {
    start: leaf({
      summary: "Start a minimum run with its goal and bar",
      options: {
        for: FOR,
        until: UNTIL,
        goal: { type: "string", value: "<text>", description: "What good looks like" },
        bar: {
          type: "string",
          multiple: true,
          value: "<dim: n/10, how checked>",
          description: "A bar dimension with its target out of ten and check (repeat)",
        },
      },
      run: ({ values }) => startMinimum(values),
    }),
    round: minimumRound,
    status: leaf({
      summary: "Show the goal, bar, rounds and time to the floor",
      run: () => printStatus("minimum"),
    }),
    end: leaf({
      summary: "End the run, before the floor only when the user asks",
      options: {
        why: {
          type: "string",
          value: "<why>",
          description:
            "Why no further pass would reach a missed target; needed from the agent when one is missed after the floor",
        },
      },
      run: ({ values }) => endMinimum(values),
    }),
  },
});

export const timeboxCommand = group({
  summary: "Stop work at a deadline and report what was found",
  details:
    "Examples:\n  pal cli timebox start --for 15m\n  pal cli timebox start --until 18:00\n\nAfter the deadline every working tool call is refused except pal cli and edits to the report, so the agent stops and reports what it has.",
  commands: {
    start: leaf({
      summary: "Start a time box for the current project or folder",
      options: {
        for: FOR,
        until: UNTIL,
        task: { type: "string", value: "<text>", description: "What is being done" },
        report: REPORT,
      },
      run: ({ values }) => startTimebox(values),
    }),
    status: leaf({
      summary: "Show the time box and the time left",
      run: () => printStatus("timebox"),
    }),
    end: leaf({ summary: "End the time box", run: () => endRun("timebox") }),
  },
});

export const unattendedCommand = group({
  summary: "Work without the user until a deadline: no questions, approved tasks first",
  details:
    'Example:\n  pal cli unattended start --until 05:30 --estimate 2h --task "…" --fallback "…"\n\nQuestions are refused, and so are subagents unless --subagents lets some run. The agent cannot stop while approved tasks are left, except to wait for a subagent. In a git repository whose project is set to proactive, a run that finishes its list goes on with tasks it picks itself, each on its own branch. The rules, tasks and log come back after a compaction.',
  commands: {
    rules: leaf({
      summary: "Show the rules a run started here would carry",
      run: printRules,
    }),
    start: leaf({
      summary: "Start an unattended run with the approved tasks",
      options: {
        until: UNTIL,
        for: FOR,
        estimate: {
          type: "string",
          value: "<duration>",
          description:
            "How long the tasks and fallbacks should take, e.g. 90m; compared with the real time at done",
        },
        task: {
          type: "string",
          multiple: true,
          value: "<text>",
          description: "An approved task, in order (repeat)",
        },
        fallback: {
          type: "string",
          multiple: true,
          value: "<text>",
          description: "A pre-approved task for when the tasks run out (repeat)",
        },
        rule: {
          type: "string",
          multiple: true,
          value: "<text>",
          description: "A rule on top of the defaults (repeat)",
        },
        subagents: {
          type: "string",
          value: "<1-4>",
          description:
            "How many subagents may run at the same time, each in its own worktree unless its type is read-only; none when left out",
        },
        report: REPORT,
      },
      run: ({ values }) => startUnattended(values),
    }),
    log: leaf({
      summary: "Append a timestamped entry to the run's log",
      args: "<entry...>",
      options: {
        task: {
          type: "string",
          value: "<n>",
          description:
            "The task it is about, by its number in status; the time since its first entry is recorded",
        },
      },
      run: ({ values, positionals }) => logEntry(positionals.join(" "), values.task),
    }),
    status: leaf({
      summary: "Show the rules, tasks, log and time left",
      run: () => printStatus("unattended"),
    }),
    done: leaf({
      summary: "Every task and fallback is finished and the report is written",
      options: {
        early: {
          type: "string",
          value: "<why>",
          description:
            "Why nothing is left to do before the deadline; needed when the run picks its own tasks",
        },
      },
      run: ({ values }) => markDone(values),
    }),
    end: leaf({
      summary: "End the run (the user is back)",
      run: () => endRun("unattended"),
    }),
  },
});
