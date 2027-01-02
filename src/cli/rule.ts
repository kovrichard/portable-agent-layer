/**
 * pal cli rule — review the adaptation rules drafted from the user's corrections.
 *
 * Subcommands:
 *   list [--all] [--json]   The draft waiting for a decision (--all: every rule)
 *   approve <id>            Turn a draft into an opinion, steering every session it applies to
 *   deny <id>               Reject a draft; it stays on record so it is not redrafted
 *   retire <id>             End an approved rule or opinion
 *   add-opinion --when W --steering S [--project [slug]] [--evidence E] [--kind K]
 *   scope <id> --project <slug> | --everywhere   Move an opinion to one project or back
 *   legacy-opinions [--reviewed]   The old opinion tracker's opinions; --reviewed sets them aside
 */

import {
  type AdaptationRule,
  decideRule,
  isAnswerable,
  isOpinion,
  readRules,
  retireRule,
  type TriggerProof,
  waitingDrafts,
} from "../opinions/adaptation-rules";
import { readTurns, type Turn } from "../opinions/adaptation-turns";
import {
  EFFECT_WINDOW_DAYS,
  type OpinionEffect,
  opinionEffectOf,
} from "../opinions/correction-rates";
import {
  projectNamesAt,
  scopeOfRule,
  withCurrentProject,
} from "../progress/project-names";
import { group, leaf, runCommand } from "../tools/lib/command";
import {
  legacyOpinionLine,
  legacyOpinionsAdvice,
  legacyOpinionsPath,
  markLegacyOpinionsReviewed,
  opinionCount,
  readLegacyOpinions,
  reviewedMessage,
} from "./legacy-opinions";
import { scopeName } from "./rule-scope";
import { ruleSizeLines } from "./rule-size";
import {
  addOpinionCommand,
  printApproved,
  scopeCommand,
  staleFileWarnings,
} from "./rule-standing";

type DecideResult = ReturnType<typeof decideRule>;

export const ruleCommand = group({
  summary: "Review the rules PAL drafted from your corrections",
  details:
    "When you have corrected one kind of mistake often enough, PAL drafts one rule, tells you, and reminds you on three later days you work. A draft steers nothing until it is approved, and a denied draft is never drafted again. Each no doubles how many corrections of that kind PAL waits for, each yes halves it. A draft you never answer lapses, which is neither: list --all still shows it, and approve and deny still work. A draft marked set-aside is from an earlier PAL, which drafted after every correction; it waits for nothing.\n\nAn approved draft is an opinion: it steers every session, everywhere or in one project only. There is no limit on how many you keep; every session loads them, so list and add-opinion show their size. list --all shows the rate of an opinion's correction kind before and after its approval, when it has one and applies everywhere.",
  aliases: { opinion: "approve" },
  commands: {
    list: leaf({
      summary: "The draft waiting for a decision, with the corrections behind it",
      options: {
        all: { type: "boolean", description: "Every rule, not only a waiting draft" },
        json: { type: "boolean", description: "Machine-readable output" },
      },
      run: ({ values }) => cmdList(values.all === true, values.json === true),
    }),
    approve: leaf({
      summary: "Approve a draft, so it steers every session it applies to",
      args: "<id>",
      run: ({ positionals: [id] }) =>
        report(decideRule(id, "approved", scopeOfRule), (rule) =>
          printApproved(id, rule)
        ),
    }),
    deny: leaf({
      summary: "Deny a draft; it stays on record so it is not drafted again",
      args: "<id>",
      run: ({ positionals }) => report(decideRule(positionals[0], "denied")),
    }),
    retire: leaf({
      summary: "End an approved rule or opinion",
      args: "<id>",
      run: ({ positionals }) => report(retireRule(positionals[0])),
    }),
    "add-opinion": addOpinionCommand,
    scope: scopeCommand,
    "legacy-opinions": leaf({
      summary:
        "Show the opinions the old opinion tracker left, to re-add the ones to keep",
      options: {
        reviewed: {
          type: "boolean",
          description:
            "Mark them reviewed: renames opinions.json to opinions.reviewed.json",
        },
      },
      run: ({ values }) =>
        values.reviewed === true ? cmdLegacyReviewed() : cmdLegacyOpinions(),
    }),
  },
});

export function runRule(args: string[]): Promise<number> {
  return runCommand(ruleCommand, args, ["pal", "cli", "rule"]);
}

function cmdList(all: boolean, json: boolean): number {
  const rules = all ? readRules() : waitingDrafts();

  if (json) {
    console.log(JSON.stringify(rules.map(withCurrentProject), null, 2));

    return 0;
  }

  const measure: Measure = { turns: readTurns(EFFECT_WINDOW_DAYS), rules: readRules() };
  const none = all ? "No rules yet." : "No drafts waiting.";
  const listed = rules.length > 0 ? rules.map((r) => formatRule(r, measure)) : [none];
  const size = ruleSizeLines(projectNamesAt(process.cwd())).join("\n");
  console.log([...listed, size].join("\n\n"));

  return 0;
}

interface Measure {
  turns: Turn[];
  rules: AdaptationRule[];
}

function formatRule(rule: AdaptationRule, measure: Measure): string {
  const label = isOpinion(rule) ? "opinion" : rule.status;

  return [
    `${rule.id}  [${label}]  ${rule.when}`,
    ...(rule.trigger
      ? [`  trigger (${rule.trigger.side}): ${rule.trigger.pattern}`]
      : []),
    `  steering: ${rule.steering}`,
    `  scope: ${scopeName(rule)}`,
    ...(rule.kind ? [`  kind: ${rule.kind}`] : []),
    ...(rule.check ? [`  check: ${rule.check}`] : []),
    ...(rule.proof ? [`  proof: ${formatProof(rule.proof)}`] : []),
    ...(rule.draftedFrom ? [`  drafted from: ${countLine(rule.draftedFrom)}`] : []),
    ...effectLines(rule, measure),
    ...rule.evidence.map((e) => `  evidence: ${e}`),
    ...decisionLines(rule),
  ].join("\n");
}

const countLine = ({ cited, shown }: NonNullable<AdaptationRule["draftedFrom"]>) =>
  `${cited} of the newest ${shown} corrections of its kind`;

const decisionLines = (rule: AdaptationRule): string[] =>
  isAnswerable(rule)
    ? [
        `  accept: pal cli rule approve ${rule.id}`,
        `  refuse: pal cli rule deny ${rule.id}`,
      ]
    : [];

function effectLines(rule: AdaptationRule, { turns, rules }: Measure): string[] {
  const effect = opinionEffectOf(rule, rules, turns);
  if (!effect) return [];

  return [
    `  effect: ${formatWindows(effect)} (${effect.verdict})`,
    `  other kinds: ${formatWindows(effect.control)}`,
  ];
}

function formatWindows({
  before,
  after,
}: Pick<OpinionEffect, "before" | "after">): string {
  return `${before.count} in ${before.turns} turns before (${before.per100.toFixed(1)}/100), ${after.count} in ${after.turns} after (${after.per100.toFixed(1)}/100)`;
}

function formatProof(proof: TriggerProof): string {
  return `fired on ${proof.firedCorrections}/${proof.corrections} corrections, ${proof.firedOrdinary}/${proof.ordinary} ordinary turns`;
}

function printEnded({ id, status, when }: AdaptationRule): number {
  const warnings = staleFileWarnings();
  console.log([`Rule ${id} ${status}: ${when}`, ...warnings].join("\n"));

  return 0;
}

function report(
  result: DecideResult,
  print: (rule: AdaptationRule) => number = printEnded
): number {
  if (result.ok) return print(result.rule);
  console.error(result.reason);

  return 1;
}

function cmdLegacyOpinions(): number {
  const legacy = readLegacyOpinions();

  if (legacy.state === "unreadable") {
    console.error(`Cannot read ${legacyOpinionsPath()}: ${legacy.reason}`);

    return 1;
  }

  if (legacy.state === "missing" || legacy.opinions.length === 0) {
    console.log("No opinions left from the old opinion tracker.");

    return 0;
  }

  console.log(
    [
      `${opinionCount(legacy.opinions.length)} from the old opinion tracker, no longer in use, highest confidence first:`,
      ...legacy.opinions.map(legacyOpinionLine),
      "",
      ...legacyOpinionsAdvice(),
    ].join("\n")
  );

  return 0;
}

function cmdLegacyReviewed(): number {
  const outcome = markLegacyOpinionsReviewed();
  const message = reviewedMessage(outcome);

  if (outcome === "taken") {
    console.error(message);

    return 1;
  }

  console.log(message);

  return 0;
}
