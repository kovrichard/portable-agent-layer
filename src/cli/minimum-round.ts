/** pal cli minimum round — log a finished pass of a minimum run, and have a fresh reader check the last one. */

import { inference } from "../inference/inference";
import { type Infer, readFresh } from "../safety/fresh-reader";
import { logMinimum } from "../safety/minimum-events";
import {
  awaitsReader,
  MAX_READER_CHECKS,
  missedTargets,
  missedText,
  scoreProblem,
} from "../safety/minimum-targets";
import { namedWorkProblem } from "../safety/reader-copy";
import { type Run, writeRun } from "../safety/run-mode";
import { leaf } from "../tools/lib/command";
import { isInGitRepo } from "../usage/session-events";
import { noRun, refuseFor, required, runOf, withCurrentSession } from "./run-common";

interface RoundValues {
  scores?: string;
  weakest?: string;
  did?: string;
  work?: string[];
}

const NOTHING_TO_READ =
  'a fresh reader scores this round, and outside a git repository PAL cannot tell what the work is: name the result with --work "<file>"';

function readerOutcome(run: Run): string {
  const missed = missedTargets(run);

  return missed.length
    ? `Its scores decide, and ${missedText(missed)}. Fix what it found, check it, and log the next round.`
    : "Its scores reach every target: the run may end. Summarise for the user, with its scores next to your own.";
}

/** The run as it is after the reading, or null when the user ended it meanwhile. */
function stillOn(started: Run): Run | null {
  const run = runOf("minimum");

  return run?.startedAt === started.startedAt ? run : null;
}

async function checkWithReader(
  logged: Run,
  work: string[],
  infer: Infer
): Promise<string> {
  const check = (logged.readerChecks ?? 0) + 1;
  writeRun({ ...logged, readerChecks: check });
  console.log(
    `A fresh reader scores the work now (check ${check}/${MAX_READER_CHECKS}).`
  );
  const verdict = await readFresh(logged, process.cwd(), work, infer);
  const run = stillOn(logged);
  if (!run) return "The run ended while it was reading.";

  if ("failed" in verdict) {
    const off = { ...run, readerOff: verdict.failed };
    writeRun(off);
    logMinimum("unread", off, new Date(), { content: { reason: verdict.failed } });

    return `No fresh reader could score the work: ${verdict.failed}. Your own scores decide; say so in the summary.`;
  }

  const scored = logged.rounds?.at(-1);
  const rounds = run.rounds?.map((round) =>
    round.at === scored?.at ? { ...round, reader: verdict } : round
  );
  const read = { ...run, rounds };
  writeRun(read);
  logMinimum("read", read, new Date(), {
    content: { own: scored?.scores, reader: verdict.scores, findings: verdict.findings },
  });

  return `The fresh reader found: ${verdict.findings}. ${readerOutcome(read)}`;
}

/** @lintignore exercised directly by test/minimum-round.spawn.test.ts */
export async function logRound(
  values: RoundValues,
  infer: Infer = inference
): Promise<number> {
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
  const work = values.work ?? [];
  const needsReader = awaitsReader(logged, now);

  refuseFor(namedWorkProblem(process.cwd(), work));

  if (needsReader && !work.length && !isInGitRepo(process.cwd()))
    refuseFor(NOTHING_TO_READ);
  writeRun(logged);
  logMinimum("round", logged, now, { content: round });
  console.log(`Round ${rounds.length} logged.`);

  if (needsReader) console.log(await checkWithReader(logged, work, infer));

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
    work: {
      type: "string",
      multiple: true,
      value: "<file>",
      description:
        "A file the fresh reader must see that git ignores or that lies outside the repository (repeat)",
    },
  },
  run: ({ values }) => logRound(values),
});
