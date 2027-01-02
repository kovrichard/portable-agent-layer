/** How much the standing rules add to every session, in tokens of about four characters. */

import { CLAUDE_HOOK_TEXT_LIMIT } from "../core/agent";
import {
  opinionsContext,
  opinionsIn,
  type ProjectNames,
  projectOpinionsContext,
  type RuleScope,
  readRules,
} from "../opinions/adaptation-rules";
import { projectNames, withCurrentProject } from "../progress/project-names";
import { newestStartBesidesRules } from "../silver/context-injections";
import { CHARS_PER_TOKEN } from "../tools/lib/context/render";
import { count } from "../tools/lib/report-rows";

const tokens = (chars: number) => Math.round(chars / CHARS_PER_TOKEN);

const loadedText = (scope: RuleScope) =>
  scope === null ? opinionsContext() : projectOpinionsContext(scope);

const sizeOf = (scope: RuleScope) =>
  `${opinionsIn(scope).length} (about ${tokens(loadedText(scope).length)} tokens)`;

const startNote = (elsewhere: boolean) =>
  elsewhere
    ? ". This is an estimate from another project's newest session start, as none is recorded here yet"
    : "";

function heavierThanTheRest(project: ProjectNames | null): string[] {
  const rest = newestStartBesidesRules(project);
  const rules = opinionsContext() + (project ? projectOpinionsContext(project) : "");
  if (rest === null || rules.length <= rest.all) return [];

  return [
    `Warning: that is more than everything else PAL loads at session start (about ${tokens(rest.all)} tokens). Retire the ones no longer needed: \`pal cli rule list --all\`, then \`pal cli rule retire <id>\`${startNote(rest.elsewhere)}.`,
  ];
}

interface OverLimit {
  chars: number;
  elsewhere: boolean;
}

/** The rest of the reminder is taken to be as long as at the newest start; Codex's also carries what Claude Code loads as files. */
function overHookLimit(project: ProjectNames): OverLimit | null {
  const rules = projectOpinionsContext(project).length;
  const rest = newestStartBesidesRules(project, ({ runtime }) => runtime !== "codex");
  if (rules === 0 || rest === null) return null;
  const chars = rules + rest.reminder - CLAUDE_HOOK_TEXT_LIMIT;

  return chars > 0 ? { chars, elsewhere: rest.elsewhere } : null;
}

export const SHORTEN_RULES =
  "Retire or shorten some: `pal cli rule list --all`, then `pal cli rule retire <id>`";

function reminderCutOff(project: ProjectNames | null): string[] {
  const over = project ? overHookLimit(project) : null;
  if (!project || !over) return [];

  return [
    `Warning: with its rules, a session-start reminder of project ${project[0]} is about ${count(CLAUDE_HOOK_TEXT_LIMIT + over.chars)} characters, ${count(over.chars)} over the ${count(CLAUDE_HOOK_TEXT_LIMIT)} Claude Code passes on. It then shows only the first 2,000, so rules and the progress tree go missing. ${SHORTEN_RULES}${startNote(over.elsewhere)}.`,
  ];
}

/** What a session of the project loads; outside a project, the everywhere rules alone. */
export function ruleSizeLines(project: ProjectNames | null): string[] {
  const here = project ? `, ${sizeOf(project)} in project ${project[0]}` : "";

  return [
    `Standing rules per session: ${sizeOf(null)} everywhere${here}`,
    ...heavierThanTheRest(project),
    ...reminderCutOff(project),
  ];
}

const cutOffFinding = (project: string, { chars, elsewhere }: OverLimit) =>
  `The rules of project ${project} make its session-start reminder about ${count(chars)} characters longer than Claude Code passes on, so part of it goes missing${startNote(elsewhere)}`;

/** One line for each project whose rules make its reminder too long. */
export function cutOffReminders(): string[] {
  const named = new Set(readRules().flatMap((r) => withCurrentProject(r).project ?? []));

  return [...named].flatMap((project) => {
    const names = projectNames(project);
    const over = names ? overHookLimit(names) : null;

    return over ? [cutOffFinding(project, over)] : [];
  });
}
