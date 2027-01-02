/**
 * What the hooks do while a run is on: refuse tool calls past the deadline,
 * refuse questions and delegation while unattended, keep an unattended agent
 * from stopping with work left, push a minimum run's agent back until its
 * floor or its targets, and say where the run stands.
 */

import { resolve } from "node:path";
import { replyAsks } from "../opinions/interaction";
import { scopeOf } from "../progress/progress-tree";
import { logDeadlineRun } from "./deadline-events";
import { logMinimum } from "./minimum-events";
import {
  END_WITH_REASON,
  endedLine,
  floorReachedMessage,
  minimumStopReason,
  nextLensName,
} from "./minimum-prompt";
import { awaitsReader, missedText, targetsPastFloor } from "./minimum-targets";
import {
  clearRun,
  describeOrders,
  isOver,
  latestEndLabel,
  minutesLeft,
  type Run,
  readRun,
  runHistory,
  untilLabel,
  writeRun,
} from "./run-mode";
import {
  awaitsSubagent,
  DELEGATE_TOOLS,
  launchRefusal,
  type SubagentLaunch,
} from "./run-subagents";
import { runsOnlyPalCli } from "./security";

export interface RunToolCall extends SubagentLaunch {
  tool: string;
  command?: string;
  filePath?: string;
  bySubagent?: boolean;
}

const ASK_TOOLS = new Set([
  "askuserquestion",
  "ask_user",
  "askuser",
  "ask_followup_question",
  "request_user_input",
]);
export const MAX_STOP_BLOCKS = 20;

function runIn(cwd: string, now: Date): Run | null {
  return readRun(scopeOf(cwd), now);
}

function writesTheReport(run: Run, call: RunToolCall, cwd: string): boolean {
  if (!run.report || !call.filePath) return false;

  return resolve(cwd, call.filePath) === resolve(cwd, run.report);
}

function finishesTheRun(run: Run, call: RunToolCall, cwd: string): boolean {
  return (
    (call.command !== undefined && runsOnlyPalCli(call.command)) ||
    writesTheReport(run, call, cwd)
  );
}

function closeCommand(run: Run): string {
  return run.kind === "unattended" ? "pal cli unattended done" : "pal cli timebox end";
}

function deadlineMessage(run: Run, call: RunToolCall): string {
  if (call.bySubagent && run.kind === "unattended")
    return `Time box ended at ${untilLabel(run)}. Stop working now and hand back what you did, what is unfinished and where it stands. The main agent writes the report and closes the run.`;
  const task = run.task ? ` (${run.task})` : "";
  const report = run.report ? ` Finish the report at ${run.report}.` : "";

  return `Time box ended at ${untilLabel(run)}${task}. Stop working now: report what you found, what is unfinished and what comes next.${report} Only \`pal cli\` and edits to the report still run. Then run \`${closeCommand(run)}\`.`;
}

function unattendedRefusal(
  run: Run,
  call: RunToolCall,
  cwd: string,
  now: Date
): string | null {
  const name = call.tool.toLowerCase();
  if (ASK_TOOLS.has(name))
    return "Unattended run: nobody can answer. Decide, log it with `pal cli unattended log`, and put the question in the report.";

  if (!DELEGATE_TOOLS.has(name)) return null;

  return run.subagents
    ? launchRefusal(run, call, cwd, now)
    : "Unattended run: one process at a time, so no subagents or workflows. Do the step yourself.";
}

const MINIMUM_END = /(?:\bpal|\bcli[\\/]index\.ts)\s+cli\s+minimum\s+end(?=[\s;&|"')]|$)/;

function endsMinimumRun(command: string | undefined): boolean {
  return command !== undefined && MINIMUM_END.test(command);
}

function earlyEndMessage(run: Run, now: Date): string {
  return `Minimum run: the floor is at ${untilLabel(run)} (${minutesLeft(run, now)} min left). Only the user ends a minimum run early, by running \`pal cli minimum end\` themselves (in Claude Code: \`! pal cli minimum end\`, or from any terminal). Keep doing passes and logging rounds.`;
}

/** What still keeps the run going past its floor; the safety cap releases it there too. */
function missedPastFloor(run: Run, now: Date) {
  return run.stopBlocks >= MAX_STOP_BLOCKS ? [] : targetsPastFloor(run, now);
}

const givesReason = (command: string | undefined): boolean =>
  /\s--why(?:[=\s]|$)/.test(command ?? "");

const awaitsCheck = (run: Run, now: Date): boolean =>
  run.stopBlocks < MAX_STOP_BLOCKS && awaitsReader(run, now);

function pastFloorRefusal(run: Run, call: RunToolCall, now: Date): string | null {
  const missed = missedPastFloor(run, now);
  const endsUnexplained = endsMinimumRun(call.command) && !givesReason(call.command);

  if (awaitsCheck(run, now))
    return endsUnexplained
      ? "Minimum run: no fresh reader has scored the work yet. Log a final round with `pal cli minimum round` first, in a call of its own with 5 minutes: PAL starts the reader, and its scores decide."
      : null;

  if (missed.length === 0) return null;

  if (endsUnexplained)
    return `Minimum run: ${missedText(missed)}, so it goes on until ${latestEndLabel(run)} at the latest. Do the next pass. When no pass you can do would raise a missed score, end it with the reason: \`${END_WITH_REASON}\`.`;

  if (!ASK_TOOLS.has(call.tool.toLowerCase())) return null;

  return `Minimum run: no questions while it is on. Pick the sensible default and note it in the next round's --did. When only the user can unblock a missed target, end the run with \`${END_WITH_REASON}\`, then ask.`;
}

function minimumRefusal(run: Run, call: RunToolCall, now: Date): string | null {
  if (isOver(run, now)) return pastFloorRefusal(run, call, now);

  if (endsMinimumRun(call.command)) return earlyEndMessage(run, now);

  if (!ASK_TOOLS.has(call.tool.toLowerCase())) return null;

  return "Minimum run: no questions before the floor; they belong in the intake. Pick the sensible default, note it in the next round's --did, and keep going.";
}

/** Why this call may not run under the scope's run, or null to let it through. */
export function runModeRefusal(
  call: RunToolCall,
  cwd: string,
  now: Date = new Date()
): string | null {
  const run = runIn(cwd, now);
  if (!run) return null;

  if (run.kind === "minimum") return minimumRefusal(run, call, now);

  if (isOver(run, now))
    return finishesTheRun(run, call, cwd) ? null : deadlineMessage(run, call);

  return run.kind === "unattended" ? unattendedRefusal(run, call, cwd, now) : null;
}

function reportPlace(run: Run): string {
  return run.report ? ` at ${run.report}` : "";
}

function stopMessage(run: Run, now: Date): string {
  if (isOver(run, now))
    return `Unattended run ended at ${untilLabel(run)}. Finalise the report${reportPlace(run)}, then run \`pal cli unattended done\`.`;

  return `Unattended until ${untilLabel(run)} (${minutesLeft(run, now)} min left): the user is not here to take a reply. Log the step you finished, then ${nextStep(run)}`;
}

function nextStep(run: Run): string {
  if (run.picksTasks)
    return 'take the next approved task, a fallback, or, when none is left, a task you pick as the run\'s rules say (`pal cli unattended status`). Keep the draft report current. When nothing is left that you can finish alone and the report is written, run `pal cli unattended done --early "<why>"`.';

  return "take the next approved task, or a fallback when none is left. Keep the draft report current. When every task and fallback is finished and the report is written, run `pal cli unattended done`.";
}

/**
 * The reason to keep an unattended agent going, or null to let it stop. Counts each block.
 * `running` is what the agent says of its subagents, null when it says nothing.
 */
export function unattendedStopReason(
  cwd: string,
  now: Date = new Date(),
  running: string[] | null = null
): string | null {
  const run = runIn(cwd, now);
  if (run?.kind !== "unattended" || run.done) return null;

  if (awaitsSubagent(run, running, now)) {
    logDeadlineRun("waiting", run, now);

    return null;
  }

  if (run.stopBlocks >= MAX_STOP_BLOCKS) return null;
  const blocked = { ...run, stopBlocks: run.stopBlocks + 1 };
  writeRun(blocked);
  logDeadlineRun("blocked", blocked, now);

  return stopMessage(run, now);
}

const LAST_PUSH_BACK = `This is the last push-back: the run's safety cap of ${MAX_STOP_BLOCKS} is reached, so your next stop ends the turn. Say in your summary that the floor was not reached.`;

function finishAtFloor(run: Run, now: Date): string {
  const finished = { ...run, done: true };
  writeRun(finished);
  logMinimum("floor", finished, now);

  return floorReachedMessage(finished);
}

function releaseAtCap(run: Run, now: Date): null {
  const released = { ...run, done: true };
  writeRun(released);
  logMinimum("capped", released, now);

  return null;
}

function pushBack(run: Run, reply: string, now: Date): string {
  const reason = minimumStopReason(run, now, replyAsks(reply)) ?? "";
  const lens = nextLensName(run);
  const blocked = {
    ...run,
    stopBlocks: run.stopBlocks + 1,
    roundsAtLastBlock: run.rounds?.length ?? 0,
  };
  writeRun(blocked);
  logMinimum("blocked", blocked, now, { lens });
  const endsBeforeFloor = blocked.stopBlocks >= MAX_STOP_BLOCKS && !isOver(run, now);

  return endsBeforeFloor ? `${reason}\n${LAST_PUSH_BACK}` : reason;
}

/** The push-back for a minimum run's agent that tries to stop, or null to let it stop. Counts each block. */
export function minimumStopGate(
  cwd: string,
  reply: string,
  now: Date = new Date()
): string | null {
  const run = runIn(cwd, now);
  if (run?.kind !== "minimum") return null;

  if (missedPastFloor(run, now).length > 0 || awaitsCheck(run, now))
    return pushBack(run, reply, now);

  if (run.done) return null;

  if (isOver(run, now)) return finishAtFloor(run, now);

  if (run.stopBlocks >= MAX_STOP_BLOCKS) return releaseAtCap(run, now);

  return pushBack(run, reply, now);
}

/** Why the scope's run keeps the agent from stopping, or null to let it stop. */
export function runStopReason(
  cwd: string,
  reply: string,
  now: Date = new Date(),
  running: string[] | null = null
): string | null {
  return unattendedStopReason(cwd, now, running) ?? minimumStopGate(cwd, reply, now);
}

function taskSuffix(run: Run): string {
  return run.task ? `: ${run.task}` : "";
}

function promptLine(run: Run, now: Date): string {
  if (run.kind === "timebox")
    return `Time box until ${untilLabel(run)}, ${minutesLeft(run, now)} min left${taskSuffix(run)}. Stop and report at the deadline.`;

  if (run.kind === "minimum")
    return `Minimum run: floor at ${untilLabel(run)}, ${minutesLeft(run, now)} min left. Goal: ${run.goal ?? ""}. Answer the user, then keep doing passes and logging rounds with \`pal cli minimum round\`. Only the user ends it early, by running \`pal cli minimum end\` themselves; yours is refused.`;

  return `Unattended run until ${untilLabel(run)}, but the user just wrote: answer them. If they are back, run \`pal cli unattended end\`.`;
}

/** A message from the user ends the time past the floor, which the agent would otherwise not know. */
function endedByMessage(run: Run, now: Date): string | null {
  if (run.kind !== "minimum" || missedPastFloor(run, now).length === 0) return null;
  logMinimum("ended", run, now, { early: false });

  return `<system-reminder>The user wrote after the floor, so the minimum run is over. ${endedLine(run, false)} Answer them, and go on with the work only if they ask.</system-reminder>`;
}

/** The per-prompt line for the scope's run. A user prompt after the deadline means the run is over, so it is cleared. */
export function runModePromptLine(cwd: string, now: Date = new Date()): string | null {
  const run = runIn(cwd, now);
  if (!run) return null;

  if (isOver(run, now)) {
    clearRun(run.scope);

    return endedByMessage(run, now);
  }

  return `<system-reminder>${promptLine(run, now)}</system-reminder>`;
}

export interface RunRecall {
  orders: string;
  history: string[];
  /** Prints the whole run. */
  command: string;
}

/** The run in full, for the context restored after a compaction. */
export function runModeRecall(cwd: string, now: Date = new Date()): RunRecall | null {
  const run = runIn(cwd, now);
  if (!run) return null;

  return {
    orders: describeOrders(run, now),
    history: runHistory(run),
    command: `pal cli ${run.kind} status`,
  };
}
