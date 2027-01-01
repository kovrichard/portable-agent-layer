/** How much the standing rules add to every session, in tokens of about four characters. */

import { HOOK_OUTPUT_LIMIT } from "../context/compact-recall";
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

function heavierThanTheRest(project: ProjectNames | null): string[] {
  const rest = newestStartBesidesRules();
  const rules = opinionsContext() + (project ? projectOpinionsContext(project) : "");
  if (rest === null || rules.length <= rest.all) return [];

  return [
    `Warning: that is more than everything else PAL loads at session start (about ${tokens(rest.all)} tokens). Retire the ones no longer needed: \`pal cli rule list --all\`, then \`pal cli rule retire <id>\`.`,
  ];
}

/** An estimate: the rest of the reminder is as long as it was at the newest session start. */
function charsOverHookLimit(project: ProjectNames): number {
  const rules = projectOpinionsContext(project).length;
  const rest = newestStartBesidesRules();
  if (rules === 0 || rest === null) return 0;

  return Math.max(0, rules + rest.reminder - HOOK_OUTPUT_LIMIT);
}

export const SHORTEN_RULES =
  "Retire or shorten some: `pal cli rule list --all`, then `pal cli rule retire <id>`";

function reminderCutOff(project: ProjectNames | null): string[] {
  const over = project ? charsOverHookLimit(project) : 0;
  if (!project || over === 0) return [];

  return [
    `Warning: with its rules, a session-start reminder of project ${project[0]} is about ${count(HOOK_OUTPUT_LIMIT + over)} characters, ${count(over)} over the ${count(HOOK_OUTPUT_LIMIT)} Claude Code passes on. It then shows only the first 2,000, so rules and the progress tree go missing. ${SHORTEN_RULES}.`,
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

export function projectsOverHookLimit(): { project: string; over: number }[] {
  const named = new Set(readRules().flatMap((r) => withCurrentProject(r).project ?? []));

  return [...named].flatMap((project) => {
    const names = projectNames(project);
    const over = names ? charsOverHookLimit(names) : 0;

    return over > 0 ? [{ project, over }] : [];
  });
}
