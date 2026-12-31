/**
 * pal cli advise: a stronger model reads this session's transcript and says
 * where the work should go next; status shows what each agent's advisor
 * resolves to, and rate records the user's verdict on each advice.
 */

import { adviceHeader } from "../advisor/advice-header";
import { type AdviseDeps, type AdviseResult, advise } from "../advisor/advise";
import {
  type GivenAdvice,
  isVerdict,
  rateAdvice,
  unratedAdvice,
  VERDICTS,
} from "../advisor/ratings";
import { AGENT_NAMES } from "../core/agent-registry";
import { advisorResolution, advisorSupported } from "../inference/advisor-model";
import { group, leaf, UsageError } from "../tools/lib/command";

const PREVIEW_CHARS = 400;

function adviceReport(result: Extract<AdviseResult, { advice: string }>): string {
  return `${adviceHeader(result.history, result.model)}\n\n${result.advice}`;
}

export async function adviseFromCli(deps?: AdviseDeps): Promise<number> {
  const result = await advise(deps);
  if ("error" in result) {
    console.error(result.error);

    return 1;
  }

  console.log(adviceReport(result));

  return 0;
}

export function advisorStatus(): string {
  return AGENT_NAMES.map((agent) => {
    const support = advisorSupported(agent) ? "" : " (not supported yet)";

    return `${agent.padEnd(12)} ${advisorResolution(agent)}${support}`;
  }).join("\n");
}

function shownAdvice(advice: GivenAdvice): string {
  const text = advice.advice.replace(/\s+/g, " ").trim();
  const preview = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text;

  return `${advice.id}  ${advice.ts.slice(0, 16).replace("T", " ")}\n  ${preview}`;
}

export function rateFromCli(id?: string, verdict?: string): string {
  if (!id) {
    const unrated = unratedAdvice();

    return unrated.length === 0
      ? "Every advice is rated."
      : `${unrated.map(shownAdvice).join("\n\n")}\n\nRate one: pal cli advise rate <id> ${VERDICTS.join("|")}`;
  }

  if (!isVerdict(verdict))
    throw new UsageError(`The verdict must be ${VERDICTS.join(" or ")}.`);
  const rated = rateAdvice(id, verdict);

  return `Rated ${rated.id} ${verdict}.`;
}

export const adviseCommand = group({
  summary: "Ask a stronger model to review this session and advise the next step",
  fallback: "ask",
  details:
    "With no command, ask runs. The advisor is off for every agent until the advisor setting names a tier or a model for it: pal cli settings set advisor.claude flagship. Only Claude Code sessions are supported so far.",
  commands: {
    ask: leaf({
      summary: "Read this session and print advice for its current moment",
      details:
        "Takes no arguments, like Claude Code's advisor tool: the running session's transcript is read from the agent's own file, cut to a budget (every user message and the recent tail kept whole), and sent to the tier or model the advisor setting names. The advice is printed and saved to the event log as advisor_call.\n\nCall it before committing to an approach, when stuck, and before declaring work done.",
      run: () => adviseFromCli(),
    }),
    status: leaf({
      summary: "Show what each agent's advisor setting resolves to",
      run: () => console.log(advisorStatus()),
    }),
    rate: leaf({
      summary: "List unrated advice, or record the user's verdict on one",
      args: "[id] [useful|noise]",
      details:
        "With no arguments, lists every advice not rated yet. With an id (or a unique prefix of it) and a verdict, records the user's verdict as an advisor_rating event. The verdict is the user's own: an agent passes only what the user said.",
      run: ({ positionals: [id, verdict] }) => console.log(rateFromCli(id, verdict)),
    }),
  },
});
