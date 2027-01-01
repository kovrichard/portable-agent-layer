/** pal cli minimum round — log a finished pass of a minimum run. */

import { logMinimum } from "../safety/minimum-events";
import { scoreProblem } from "../safety/minimum-targets";
import { writeRun } from "../safety/run-mode";
import { leaf } from "../tools/lib/command";
import { noRun, refuseFor, required, runOf, withCurrentSession } from "./run-common";

function logRound(values: { scores?: string; weakest?: string; did?: string }): number {
  const round = {
    scores: required(values.scores, "--scores"),
    weakest: required(values.weakest, "--weakest"),
    did: required(values.did, "--did"),
  };
  const found = runOf("minimum");
  if (!found) return noRun("minimum");

  if (found.latestEnd) refuseFor(scoreProblem(found.bar ?? [], round.scores));
  const now = new Date();
  const run = withCurrentSession(found);
  const rounds = [...(run.rounds ?? []), { at: now.toISOString(), ...round }];
  const logged = { ...run, rounds };
  writeRun(logged);
  logMinimum("round", logged, now, { content: round });
  console.log(`Round ${rounds.length} logged.`);

  return 0;
}

export const minimumRound = leaf({
  summary: "Log a finished pass: scores against the bar, the weakest part, what changed",
  options: {
    scores: {
      type: "string",
      value: "<dim: n/10, ...>",
      description: "Score per bar dimension, by its name",
    },
    weakest: { type: "string", value: "<text>", description: "The weakest part now" },
    did: { type: "string", value: "<text>", description: "What this pass changed" },
  },
  run: ({ values }) => logRound(values),
});
