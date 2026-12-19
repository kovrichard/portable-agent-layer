/**
 * When the agent should call pal cli advise: injected each session, and again
 * after compaction, only for an agent whose advisor is on and supported.
 */

import { getActiveAgent } from "../core/agent";
import { advisorChoice, advisorSupported } from "../inference/advisor-model";

// 2026-12-19: the advisor's inference timeout is 300 s; the Bash call needs headroom above it
const BASH_TIMEOUT_MS = 330_000;

const RULE = `## Advisor

\`pal cli advise\` sends this session's transcript to a stronger model, which advises on the current moment. It takes no arguments, runs 30-60 s and costs about 1 USD: run it through Bash with a timeout of ${BASH_TIMEOUT_MS} ms. If you also have a built-in advisor tool, use this command instead.

Call it:
- Before substantive work: after orienting (finding files, reading what is there), before writing, editing or committing to an approach.
- When stuck: errors recurring, an approach not converging, results that do not fit.
- When you believe the task is done, after making the result durable (written, committed), before you report.

On short reactive tasks where the next step is dictated by output you just read, skip it.

Give the advice serious weight. If a step it suggests fails when tried, or a primary source contradicts it, adapt; when your evidence and the advice conflict, say so instead of switching silently.

Only the main session calls it: a subagent's call would read the parent's transcript. When the user says an advice was useful or noise, record exactly that with \`pal cli advise rate <id> useful|noise\` (\`pal cli advise rate\` lists the ids); never rate an advice yourself.`;

/** By the running agent, not the reminder's format: Antigravity borrows Claude's. */
export function advisorCallingRule(agent: string = getActiveAgent()): string {
  if (!advisorSupported(agent)) return "";

  return "off" in advisorChoice(agent) ? "" : RULE;
}
