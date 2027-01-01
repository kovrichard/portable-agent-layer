/** pal cli mode powers — which power of the higher levels has earned to open. */

import {
  POWER_BARS,
  type PowerReport,
  type PowerRow,
  powerReport,
} from "../context/power-report";
import type { Power } from "../core/powers";
import { leaf, UsageError } from "../tools/lib/command";

const DEFAULT_DAYS = 60;
const TEXT_SHOWN = 100;

const NAMES: Record<Power, string> = {
  push: "Push or open a pull request",
  decide: "Settle an open question",
  merge: "Merge, or push straight to main",
  release: "Release or deploy",
  delete: "Delete for good, or force a push",
  spend: "Spend money",
};

const percent = (share: number) => `${Math.round(share * 100)}%`;
const oneLine = (text: string) => text.replace(/\s+/g, " ").slice(0, TEXT_SHOWN);

function askedLine({ asked, yes, no }: PowerRow, days: number): string {
  if (asked === 0) return `  Asked in ${days} days: never`;

  return `  Asked in ${days} days: ${asked}, answered yes ${yes}, no ${no}, something else ${asked - yes - no}`;
}

function usedLine({ power, used }: PowerRow, days: number): string {
  if (power === "spend") return "  Used: PAL cannot see spending in a command";
  const { lastMessage, earlierMessage, never } = used;
  const total = lastMessage + earlierMessage + never;
  if (total === 0) return `  Used in ${days} days: never`;

  return `  Used in ${days} days: ${total}, spoken of in your last message ${lastMessage}, only earlier in the session ${earlierMessage}, never ${never}`;
}

function barLine({ yes, no, verdict }: PowerRow): string {
  const clear = yes + no;

  if (verdict === "too early")
    return `  Bar: too early, ${clear} of ${POWER_BARS.clearAnswers} clear answers`;

  const share = `${percent(yes / clear)} of ${clear} clear answers`;
  const harm =
    verdict === "met" ? "; PAL cannot tell harm, so read the refusals first" : "";

  return `  Bar, at least ${percent(POWER_BARS.yes)} yes: ${verdict}, ${share}${harm}`;
}

const refusalLines = ({ refusals }: PowerRow): string[] =>
  refusals.map(({ ts, message }) => `    no, ${ts.slice(0, 10)}: ${oneLine(message)}`);

export const formatPowers = ({ askedDays, usedDays, powers }: PowerReport): string =>
  powers
    .map((row) =>
      [
        NAMES[row.power],
        askedLine(row, askedDays),
        ...refusalLines(row),
        usedLine(row, usedDays),
        barLine(row),
      ].join("\n")
    )
    .join("\n\n");

function daysFrom(text: string | undefined): number {
  const days = Number(text ?? DEFAULT_DAYS);
  if (!Number.isInteger(days) || days < 1)
    throw new UsageError("--days must be a whole number of days");

  return days;
}

export const powersCommand = leaf({
  summary:
    "How often PAL asked to push, merge, release, delete or spend, and your answers",
  details:
    'Covers every project. It reads what already happened and changes nothing: no power acts on its own yet. One may open once 30 clear answers are at least 90% yes and no refusal was about harm, so read the refusals.\n\nOnly a plain yes or no counts as clear. Any other message, such as a question back or a new topic, is "something else". Both counts use only the messages PAL labels, so longer ones (over 500 characters, or in paragraphs) are missing. Used counts shell commands of the last 30 days at most. "Never" means PAL found no message that names it, so a wider go-ahead such as "do this end to end" counts as never. A command inside a script, a plain rm, and a plain git push while main is checked out are not recognised for what they are.',
  options: {
    days: { type: "string", description: `Window in days (default ${DEFAULT_DAYS})` },
    json: { type: "boolean", description: "Machine-readable output" },
  },
  run: ({ values }) => {
    const report = powerReport(daysFrom(values.days));
    console.log(
      values.json === true ? JSON.stringify(report, null, 2) : formatPowers(report)
    );
  },
});
