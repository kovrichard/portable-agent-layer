/** pal cli helpers — which subagents helped with a task, and what the checkers among them found. */

import {
  type FinishedHelper,
  HELPER_RESULTS,
  type HelperReport,
  helperReport,
  recordHelper,
  TASKS_TO_JUDGE,
} from "../progress/helpers";
import { group, leaf, UsageError } from "../tools/lib/command";
import { positiveInteger, wholeNumber } from "./prune-prompt";

const ROLE = /^[\p{L}\d][\p{L}\d-]{0,39}$/u;

function findingsFrom(found?: string, serious?: string): FinishedHelper["findings"] {
  if (found === undefined && serious === undefined) return undefined;

  if (found === undefined) throw new UsageError("--serious needs --found");
  const counts = {
    found: wholeNumber(found, "--found"),
    serious: wholeNumber(serious ?? "0", "--serious"),
  };
  if (counts.serious > counts.found)
    throw new UsageError("--serious counts some of the findings, so at most --found");

  return counts;
}

interface RecordOptions {
  role?: string;
  job?: string;
  result?: string;
  found?: string;
  serious?: string;
}

function helperFrom({ role = "", job = "", ...given }: RecordOptions): FinishedHelper {
  const result = HELPER_RESULTS.find((known) => known === given.result);

  if (!ROLE.test(role))
    throw new UsageError("--role must be one word of at most 40 characters");

  if (!job.trim()) throw new UsageError("--job is required: one line on what it did");

  if (!result) throw new UsageError("--result must be kept, redone or dropped");

  return {
    role: role.toLowerCase(),
    job: job.trim(),
    result,
    findings: findingsFrom(given.found, given.serious),
  };
}

function record(helper: FinishedHelper): number {
  const recorded = recordHelper(helper);
  if (!recorded) {
    console.error("The helper could not be written to the event log.");

    return 1;
  }

  const { id, item } = recorded;
  const where = item ? `${item.title} [${item.id}]` : "no item of the progress tree";
  console.log(
    `Recorded ${helper.role}, ${helper.result}, on ${where}.\nTake it back with: pal cli evidence forget ${id}`
  );

  return 0;
}

type Row = HelperReport["roles"][number];

const each = (total: number, count: number) => Math.round((total / count) * 10) / 10;

const foundLine = ({ checks, found, serious }: Row) =>
  checks === 0
    ? "  Checks: none"
    : `  Checks: ${checks}, found what was missed: ${found} (${each(found, checks)} per check), serious: ${serious} (${each(serious, checks)} per check)`;

const tokensLine = ({ tokens, tokensKnownFor, used }: Row) =>
  tokensKnownFor === 0
    ? "  Tokens: not known"
    : `  Tokens: ${Math.round(tokens / tokensKnownFor)} each, known for ${tokensKnownFor} of ${used}`;

const roleLines = (row: Row) => [
  `${row.role}: used ${row.used}, kept ${row.kept}, redone ${row.redone}, dropped ${row.dropped}`,
  foundLine(row),
  tokensLine(row),
];

function killLine({ tasks, foundIn, verdict }: HelperReport["killCriterion"]): string {
  const advice =
    verdict === "met" ? ", so tell the user that checkers stopped paying" : "";

  return `Kill criterion, checkers find nothing in the newest ${TASKS_TO_JUDGE} tasks that had one: ${verdict}${advice}. Tasks judged: ${tasks}, with findings: ${foundIn}.`;
}

export function formatHelpers({ days, roles, killCriterion }: HelperReport): string {
  const window = days === null ? "ever recorded" : `of the last ${days} days`;

  if (roles.length === 0) return `No helpers ${window}.`;

  return [
    `Helpers ${window}:`,
    ...roles.flatMap(roleLines),
    killLine(killCriterion),
  ].join("\n");
}

const recordCommand = leaf({
  summary: "Record one finished helper on the progress tree item you work on",
  details:
    "It lands on the active item, or on the one this session worked on last, finished or not.\n\nGive --found for a helper that checked another's work, also when it found nothing: that makes it a checker in the report. Use the description you started the helper with as --job, so the report can find its tokens.\n\nRecord each helper once, when its work is over, with the total of all rounds. The same role and job recorded again in the same task is the same helper: the newest result stands, with the highest --found and --serious. To correct a number downwards, first take the record back: pal cli evidence forget with the id it printed.",
  options: {
    role: { type: "string", description: "What it was, in one word" },
    job: { type: "string", description: "What it did, in one line" },
    result: {
      type: "string",
      value: "kept|redone|dropped",
      description: "Whether its work was used, done again or thrown away",
    },
    found: {
      type: "string",
      value: "n",
      description: "What it found that the one who did the work had missed",
    },
    serious: {
      type: "string",
      value: "n",
      description: "How many of those were serious (default 0)",
    },
  },
  run: ({ values }) => record(helperFrom(values)),
});

const reportCommand = leaf({
  summary: "How often each role was used and kept, what it found and what it cost",
  details:
    "Covers every project. The kill criterion is about checkers alone, and judges the newest five tasks that had one, whatever --days says. A task is a topmost item of the progress tree with everything under it.\n\nTokens are known only for a helper that Claude Code waited for, and only when its --job was the description of one subagent call in that session. A helper in the background leaves no count in the log, and no other agent, Codex included, logs one.",
  options: {
    days: { type: "string", value: "n", description: "Only the last n days" },
    json: { type: "boolean", description: "Machine-readable output" },
  },
  run: ({ values: { days, json } }) => {
    const report = helperReport(
      days === undefined ? null : positiveInteger(days, "--days")
    );
    console.log(json ? JSON.stringify(report, null, 2) : formatHelpers(report));
  },
});

export const helpersCommand = group({
  summary: "Which subagents helped with a task, and what the checkers found",
  fallback: "report",
  commands: { record: recordCommand, report: reportCommand },
});
