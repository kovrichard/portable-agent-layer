/**
 * How many subagents an unattended run has going. Each holds one slot file
 * beside the run, created exclusively, so two launches at once cannot both take
 * the last one. Claude Code's own list of running subagents, which comes with
 * every stop, corrects the slots: one whose subagent died silently is freed.
 */

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { toolUseIdOf } from "../bronze/ledger-hook";
import { normalizeToolUse } from "../core/agent";
import { runningSubagentsOf, subagentIdOf } from "../core/hook-payload";
import { scopeOf } from "../progress/progress-tree";
import { resultOf } from "../usage/tool-events";
import { isReadOnlyAgent } from "./read-only-agents";
import { type Run, readRun, subagentSlots } from "./run-mode";

export const DELEGATE_TOOLS = new Set(["agent", "task", "workflow", "spawn_agent"]);

/** Long enough to create a worktree; a launch without an outcome by then never became a subagent. */
const LAUNCH_MS = 120_000;

export interface SubagentLaunch {
  /** The agent's own id for the call, which its outcome comes back under. */
  callId?: string;
  isolation?: string;
  agentType?: string;
}

interface Holder {
  /** The call that took the slot, until its subagent has an id. */
  callId?: string;
  agentId?: string;
  at: string;
}

interface TakenSlot extends Holder {
  file: string;
}

const slotsOf = (run: Run): string[] => subagentSlots(run.scope, run.subagents);

function readSlot(file: string): TakenSlot[] {
  if (!existsSync(file)) return [];

  try {
    return [{ ...(JSON.parse(readFileSync(file, "utf-8")) as Holder), file }];
  } catch {
    return [{ file, at: new Date(0).toISOString() }];
  }
}

const takenSlots = (run: Run): TakenSlot[] => slotsOf(run).flatMap(readSlot);

const free = ({ file }: TakenSlot): void => rmSync(file, { force: true });

function takeSlot(run: Run, holder: Holder): boolean {
  return slotsOf(run).some((file) => {
    try {
      writeFileSync(file, JSON.stringify(holder), { flag: "wx" });

      return true;
    } catch {
      return false;
    }
  });
}

/** Makes the slots match who is running. A launch made after `launchedBefore` is not on that list yet, so it keeps its slot. */
function recount(run: Run, running: string[], now: Date, launchedBefore: number): void {
  const withoutSlot = new Set(running);

  for (const slot of takenSlots(run)) {
    const inUse = slot.agentId
      ? withoutSlot.delete(slot.agentId)
      : Date.parse(slot.at) > launchedBefore;

    if (!inUse) free(slot);
  }

  for (const agentId of withoutSlot) takeSlot(run, { agentId, at: now.toISOString() });
}

/** Why this launch may not go ahead, or null once it holds a slot. */
export function launchRefusal(
  run: Run,
  call: SubagentLaunch & { tool: string },
  cwd: string,
  now: Date
): string | null {
  if (call.tool.toLowerCase() === "workflow")
    return "Unattended run: no workflows, because nothing limits how many agents one starts. Launch single subagents, or do the step yourself.";

  if (call.isolation !== "worktree" && !isReadOnlyAgent(call.agentType, cwd))
    return 'Unattended run: this subagent would edit files in your checkout. Launch it with isolation: "worktree". Only a read-only type goes without: Explore, Plan, or one whose definition lists its tools and none that edits.';

  if (takeSlot(run, { callId: call.callId, at: now.toISOString() })) return null;

  return `Unattended run: ${run.subagents} of ${run.subagents} subagents are running, which is all this run allows. Go on with work of your own, or end your turn: you are woken when one finishes. If none is running any more, ending your turn frees the slots.`;
}

function backgroundAgentOf(payload: Record<string, unknown>): string | null {
  const result = (resultOf(payload) ?? {}) as { status?: unknown; agentId?: unknown };

  return result.status === "async_launched" && typeof result.agentId === "string"
    ? result.agentId
    : null;
}

/** What became of a launch that was let through: its slot takes the subagent's id, or is free again. */
export function settleLaunch(
  payload: Record<string, unknown>,
  cwd: string = process.cwd()
): void {
  const tool = normalizeToolUse(payload)?.toolName.toLowerCase();
  const callId = toolUseIdOf(payload);
  if (!tool || !callId || !DELEGATE_TOOLS.has(tool)) return;
  const run = readRun(scopeOf(cwd));
  const slot = run && takenSlots(run).find((taken) => taken.callId === callId);
  if (!slot) return;
  const agentId = backgroundAgentOf(payload);

  if (agentId) writeFileSync(slot.file, JSON.stringify({ agentId, at: slot.at }));
  else free(slot);
}

/** Frees the slot of a subagent that finished, and of any that is no longer running. */
export function subagentStopped(
  payload: object | null,
  cwd: string,
  now: Date = new Date()
): void {
  const stopped = subagentIdOf(payload);
  const run = stopped ? readRun(scopeOf(cwd), now) : null;
  if (!run?.subagents) return;
  const running =
    runningSubagentsOf(payload) ?? takenSlots(run).flatMap((slot) => slot.agentId ?? []);
  const others = running.filter((id) => id !== stopped);

  recount(run, others, now, now.getTime() - LAUNCH_MS);
}

/** Whether a subagent is still going, whose end wakes the main agent. */
export function awaitsSubagent(run: Run, running: string[] | null, now: Date): boolean {
  if (!run.subagents || !running) return false;
  recount(run, running, now, now.getTime());

  return running.length > 0;
}
