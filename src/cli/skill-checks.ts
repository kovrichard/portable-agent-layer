/** pal cli skill checks / label — what the background checks of used skills found. */

import { SPEAK_BAR } from "../context/skill-check-due";
import {
  type CheckedSkill,
  LABELS,
  type Label,
  labelSuggestion,
  type SkillCheck,
  type SkillCheckReport,
  skillCheckReport,
} from "../context/skill-check-report";
import { leaf, UsageError } from "../tools/lib/command";

const DEFAULT_DAYS = 60;
const ID_SHOWN = 8;
const EVIDENCE_SHOWN = ["missing", "failed", "retried", "corrected", "deviated"];

function daysFrom(text: string | undefined): number {
  const days = Number(text ?? DEFAULT_DAYS);
  if (!Number.isInteger(days) || days < 1)
    throw new UsageError("--days must be a whole number of days");

  return days;
}

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

function countedIn({ evidence }: SkillCheck): string {
  const counts = EVIDENCE_SHOWN.filter((kind) => evidence[kind] > 0).map(
    (kind) => `${kind} ${evidence[kind]}`
  );

  return counts.length ? `; counted: ${counts.join(", ")}` : "";
}

function suggestionLines(check: SkillCheck): string[] {
  const label = check.label ? `, you said ${check.label}` : "";

  return [
    `  ${check.ts.slice(0, 10)}  ${check.id.slice(0, ID_SHOWN)}  followed: ${check.followed}, useful: ${check.useful}${countedIn(check)}${label}`,
    `    change: ${check.suggestion}`,
    `    at: "${check.step}"`,
    `    because: "${check.quote}"`,
  ];
}

const skillLines = (skill: CheckedSkill): string[] => [
  `${skill.skill}: ${plural(skill.uses, "use")} looked at, ${skill.judged} judged by a model, ${plural(skill.suggestions.length, "suggestion")}, $${skill.costUsd.toFixed(2)}`,
  ...skill.suggestions.flatMap(suggestionLines),
];

function barLine({ labelled, verdict }: SkillCheckReport): string {
  const known = labelled.right + labelled.wrong;

  return `In shadow: no skill is changed; the feedback row only asks you whether a suggestion is right. Before PAL may do more, ${SPEAK_BAR.labelled} suggestions you labelled must be at least ${SPEAK_BAR.right * 100}% right: ${verdict}, ${labelled.right} right of ${known}.`;
}

export const formatChecks = (report: SkillCheckReport): string =>
  [
    ...(report.skills.length
      ? report.skills.map((skill) => skillLines(skill).join("\n"))
      : [`No skill use was checked in the last ${report.days} days.`]),
    barLine(report),
  ].join("\n\n");

export const skillChecksCommand = leaf({
  summary: "What PAL found when it looked at each skill after its use, in shadow",
  details:
    "When the work a skill was loaded for is over, PAL counts in code what went wrong, and now and then asks a model whether the skill could be followed, whether it helped and what to change in it. Skills with the newest suggestion come first. Nothing is changed in any skill. A suggestion's text stays on the machine that made it. Switch it off with dynamicContext.skillChecks; skillChecks.perDay limits the model calls.",
  args: "[name]",
  options: {
    days: { type: "string", description: `Window in days (default ${DEFAULT_DAYS})` },
    json: { type: "boolean", description: "Machine-readable output, every check in it" },
  },
  run: ({ positionals, values }) => {
    const report = skillCheckReport(daysFrom(values.days), positionals[0]);
    console.log(
      values.json === true ? JSON.stringify(report, null, 2) : formatChecks(report)
    );
  },
});

const isLabel = (value: string): value is Label =>
  (LABELS as readonly string[]).includes(value);

export const skillLabelCommand = leaf({
  summary: "Say whether a suggestion of `skill checks` was right, which its bar counts",
  details:
    "Right means the change would have helped. The id is the one `skill checks` shows; labelling it again replaces the earlier answer.",
  args: "<check> <right|wrong>",
  run: ({ positionals: [id, label] }) => {
    if (!isLabel(label)) throw new UsageError("say right or wrong");

    if (!labelSuggestion(id, label))
      throw new UsageError(`no single suggestion starts with ${id}`);
    console.log(`Recorded: ${id} was ${label}`);
  },
});
