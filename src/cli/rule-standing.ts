/** pal cli rule add-opinion and scope: writing a standing rule and choosing where it applies. */

import { writeContextDigests } from "../hooks/handlers/context-digests";
import {
  type AdaptationRule,
  addOpinion,
  moveOpinion,
  type OpinionInput,
  type RuleScope,
} from "../opinions/adaptation-rules";
import { CORRECTION_KINDS, type CorrectionKindName } from "../opinions/correction-kind";
import { projectNamesAt } from "../progress/project-names";
import { leaf, UsageError } from "../tools/lib/command";
import { appliesWhere, askedProject, askedScope } from "./rule-scope";
import { ruleSizeLines } from "./rule-size";

const PROJECT = {
  type: "string",
  value: "[<slug>]",
  valueOptional: true,
} as const;

function correctionKind(kind: string | undefined): CorrectionKindName | undefined {
  if (kind === undefined || CORRECTION_KINDS.includes(kind as CorrectionKindName))
    return kind as CorrectionKindName | undefined;
  throw new UsageError(`--kind must be one of ${CORRECTION_KINDS.join(", ")}`);
}

function required(name: string, value: string | undefined): string {
  if (!value?.trim()) throw new UsageError(`--${name} is required`);

  return value.trim();
}

/** Rewrites the files every project loads, and says which of them still hold the old rules. */
export function staleFileWarnings(): string[] {
  return writeContextDigests().map(
    (path) =>
      `Warning: PAL could not write ${path}, so new sessions that load it do not see this change yet.`
  );
}

/** Sizes are those of the project the rule is for, else of the one this folder is in. */
function printSaved(rule: AdaptationRule, change: string, scope: RuleScope): number {
  const warnings = staleFileWarnings();
  const project = scope ?? projectNamesAt(process.cwd());
  console.log(
    [
      `Rule ${rule.id} ${change} ${appliesWhere(rule)}: ${rule.when}`,
      ...ruleSizeLines(project),
      ...warnings,
    ].join("\n")
  );

  return 0;
}

function add(input: OpinionInput, scope: RuleScope): number {
  const { rule, unchanged } = addOpinion(input, scope);
  if (!unchanged) return printSaved(rule, "saved,", scope);
  const savedWider = scope !== null && rule.project === undefined;

  return printSaved(rule, savedWider ? "already" : "was already saved,", scope);
}

function move(id: string, scope: RuleScope): number {
  const result = moveOpinion(id, scope);

  if (!result.ok) {
    console.error(result.reason);

    return 1;
  }

  return printSaved(result.rule, result.unchanged ? "already" : "now", scope);
}

export const addOpinionCommand = leaf({
  summary: "Write an opinion by hand; it is approved at once",
  details:
    "It applies everywhere unless --project names one project. The same words saved twice stay one opinion.",
  options: {
    when: { type: "string", description: "The situation, in one sentence" },
    steering: { type: "string", description: "The instruction, imperative" },
    project: {
      ...PROJECT,
      description: "Only in this project; with no slug, the project of this folder",
    },
    evidence: { type: "string", description: "Why it is needed" },
    kind: {
      type: "string",
      description:
        "The correction kind it prevents; list shows that kind's rate for a rule that applies everywhere",
    },
  },
  run: ({ values: { when, steering, project, evidence, kind } }) =>
    add(
      {
        when: required("when", when),
        steering: required("steering", steering),
        kind: correctionKind(kind),
        evidence: evidence?.trim() ? [evidence.trim()] : [],
      },
      project === undefined ? null : askedProject(project)
    ),
});

export const scopeCommand = leaf({
  summary: "Move an opinion to one project, or back to everywhere",
  args: "<id>",
  options: {
    project: {
      ...PROJECT,
      description: "Only in this project; with no slug, the project of this folder",
    },
    everywhere: { type: "boolean", description: "In every project" },
  },
  run: ({ positionals: [id], values }) =>
    move(id, askedScope(values.project, values.everywhere === true)),
});
