#!/usr/bin/env bun
/**
 * Interaction report — how the user's turns went, and how replies differ under
 * each measured label.
 *
 * Usage: pal cli interaction report [--days N]
 */

import { claimChecksSince } from "../../opinions/claim-log";
import { turnsSince } from "../../opinions/interaction";
import { loggedReplies } from "../../silver/replies";
import { group, leaf, runCommand, UsageError } from "../lib/command";
import {
  claimCheckLines,
  closingLineLines,
  reportLines,
  summarize,
} from "../lib/interaction-report";
import { scriptArgs } from "../lib/script-args";

const DETAILS = `Reads the measured turns from the event log in records/bronze/events/ and the older
memory/signals/interaction/ files (features only, no text) and prints turns, channels, reactions, the hints sent, per agent the
turns, replies filed and hints sent, and for each label (short, long, fast,
skimming, friction) how the replies written while it was active compare with
the replies written while none was. PAL no longer tells the agent about a label;
it logs the hint it would have given, and the turns since then are counted and
compared apart from the older ones. Then how many replies ended with the
closing line the instructions ask for. Last, the replies that claimed a result
(records/claim-checks/), and which of them had no command behind the
claim or were sent back.`;

const DAY_MS = 86_400_000;

export const command = group({
  summary: "How the user's turns went, and how replies differ under each label",
  commands: {
    report: leaf({
      summary: "Print the interaction report",
      options: {
        days: {
          type: "string",
          value: "<n>",
          description: "Days to look back (default 7)",
        },
      },
      details: DETAILS,
      run: ({ values }) => printReport(Number(values.days ?? "7")),
    }),
  },
});

export function run(argv: string[] = scriptArgs()): Promise<number> {
  return runCommand(command, argv, ["pal", "cli", "interaction"]);
}

function printReport(days: number): undefined {
  if (!(days > 0)) throw new UsageError("--days must be a positive number");
  const since = new Date(Date.now() - days * DAY_MS);
  const events = turnsSince(since);
  const lines = [
    ...reportLines(summarize(events), days),
    ...closingLineLines(loggedReplies(since)),
    ...claimCheckLines(claimChecksSince(since)),
  ];

  for (const line of lines) console.log(line);
}

if (import.meta.main) process.exit(await run());
