/**
 * pal cli advise: a stronger model reads this session's transcript and says
 * where the work should go next.
 */

import { type AdviseDeps, type AdviseResult, advise } from "../advisor/advise";
import type { FittedHistory } from "../advisor/history";
import { leaf } from "../tools/lib/command";

function cutNote(history: FittedHistory): string {
  const cuts = [
    history.trimmedEntries && `${history.trimmedEntries} shortened`,
    history.omittedEntries && `${history.omittedEntries} omitted`,
  ].filter(Boolean);

  return cuts.length ? ` (${cuts.join(", ")})` : "";
}

function adviceReport(result: Extract<AdviseResult, { advice: string }>): string {
  const { history } = result;
  const model = result.model ? ` (${result.model})` : "";
  const header = `Advisor${model} read ${history.entries} entries${cutNote(history)}:`;

  return `${header}\n\n${result.advice}`;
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

export const adviseCommand = leaf({
  summary: "Ask a stronger model to review this session and advise the next step",
  details:
    "Takes no arguments, like Claude Code's advisor tool: the running session's transcript is read from the agent's own file, cut to a budget (every user message and the recent tail kept whole), and sent to the flagship tier. The advice is printed and saved to the event log as advisor_call.\n\nCall it before committing to an approach, when stuck, and before declaring work done. Only Claude Code sessions are supported so far.",
  run: () => adviseFromCli(),
});
