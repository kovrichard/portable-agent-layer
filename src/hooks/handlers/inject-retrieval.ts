/**
 * UserPromptSubmit handler: inject the prompt-time context into the prompt.
 *
 * Called from UserPromptOrchestrator. Prints a `<system-reminder>` block to stdout
 * (Claude Code prepends UserPromptSubmit hook stdout to the prompt). Fail-closed:
 * any error produces empty output, never blocks the prompt.
 */

import { dueNudgeReminder } from "../../context/daily-nudge";
import { selfCheckWording } from "../../context/mode";
import { observeRepoState } from "../../context/repo-state";
import { getSkillReminder } from "../../context/skill-match";
import { promptContextResponse } from "../../core/agent";
import { logDebug, logError } from "../../core/log";
import { isSystemText } from "../../core/prompt-text";
import { isEnabled } from "../../core/settings";
import { getWallClockReminder } from "../../core/wall-clock";
import { getEntityReminder } from "../../knowledge/entity-cards";
import { promptRulesReminder } from "../../opinions/adaptation-steering";
import { observeTurn } from "../../opinions/interaction";
import { getSteeringReminder } from "../../opinions/steering";
import { parkPromptContext } from "../../progress/parked-context";
import { progressTreePromptLine } from "../../progress/progress-tree-context";
import { scheduledPromptsReminder } from "../../progress/scheduled-prompts";
import { runModePromptLine } from "../../safety/run-mode-gate";

const BUDGET_MS = 250;

/** Run sync work on the prompt path, containing any throw. A synchronous call cannot
 *  be preempted on a single thread, so the budget is measured and logged, never
 *  enforced — an overrun still returns its result rather than being discarded.
 *  @lintignore exported for test/inject-retrieval.test.ts */
export function withinBudget<T>(work: () => T, ms: number): T | null {
  const started = performance.now();

  try {
    return work();
  } catch (err) {
    logError("inject-retrieval", err);

    return null;
  } finally {
    const elapsed = performance.now() - started;
    if (elapsed > ms) {
      logDebug("inject-retrieval", `over budget: ${elapsed.toFixed(0)}ms > ${ms}ms`);
    }
  }
}

/** MUST be called at most once per hook run — the JSON shapes are a single object
 *  on stdout, so all prompt-time context is merged before this call. */
function writeForAgent(reminder: string, sessionId?: string): void {
  const response = promptContextResponse(reminder);
  if (response) process.stdout.write(response);
  else if (sessionId) parkPromptContext(sessionId, reminder);
}

/** Merge every prompt-time source — the wall clock, the repo state, contextual steering, skill
 *  matches, entity cards — into one payload, or null when none of them
 *  produced anything. The clock leads: it is the only part that is true of the
 *  moment rather than of the prompt. The optional last part is appended after every other source.
 *  A process that serves sessions of several folders gives the session's own.
 *  @lintignore dynamically imported by opencode plugin */
export async function getPromptContext(
  prompt: string,
  sessionId?: string,
  lastPart?: string | null,
  sessionFolder?: string
): Promise<string | null> {
  const userText = isSystemText(prompt) ? "" : prompt;
  const cwd = sessionFolder ?? process.cwd();

  if (userText) withinBudget(() => observeTurn(userText, sessionId), BUDGET_MS);
  const parts = [
    getWallClockReminder(),
    userText && withinBudget(() => runModePromptLine(cwd), BUDGET_MS),
    userText && withinBudget(() => scheduledPromptsReminder(cwd, sessionId), BUDGET_MS),
    userText && withinBudget(() => promptRulesReminder(userText, sessionId), BUDGET_MS),
    withinBudget(() => observeRepoState(cwd, sessionId ?? null), BUDGET_MS),
    withinBudget(
      () => progressTreePromptLine(userText, sessionFolder, sessionId),
      BUDGET_MS
    ),
    withinBudget(() => dueNudgeReminder(), BUDGET_MS),
    userText &&
      withinBudget(
        () => getSteeringReminder(userText, selfCheckWording(sessionFolder)),
        BUDGET_MS
      ),
    userText && getSkillReminder(userText, sessionId ?? null),
    userText &&
      isEnabled("entityCards") &&
      withinBudget(() => getEntityReminder(userText), BUDGET_MS),
    lastPart,
  ].filter((p): p is string => Boolean(p));

  return parts.length > 0 ? parts.join("\n\n") : null;
}

/** Gather all prompt-time context and do the one per-agent write. Returns the
 *  combined reminder that was injected, or null if there was nothing to inject. */
export async function injectPromptContext(
  prompt: string,
  sessionId?: string,
  lastPart?: string | null
): Promise<string | null> {
  const combined = await getPromptContext(prompt, sessionId, lastPart);
  if (combined) writeForAgent(combined, sessionId);

  return combined;
}
