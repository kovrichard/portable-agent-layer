/** How much the standing rules add to every session, in tokens of about four characters. */

import {
  opinionsContext,
  opinionsIn,
  type ProjectNames,
  projectOpinionsContext,
  type RuleScope,
} from "../opinions/adaptation-rules";
import { newestStartBesidesRules } from "../silver/context-injections";

const CHARS_PER_TOKEN = 4;

const tokens = (chars: number) => Math.round(chars / CHARS_PER_TOKEN);

const loadedText = (scope: RuleScope) =>
  scope === null ? opinionsContext() : projectOpinionsContext(scope);

const sizeOf = (scope: RuleScope) =>
  `${opinionsIn(scope).length} (about ${tokens(loadedText(scope).length)} tokens)`;

function heavierThanTheRest(project: ProjectNames | null): string[] {
  const rest = newestStartBesidesRules();
  const rules = opinionsContext() + (project ? projectOpinionsContext(project) : "");
  if (rest === null || rules.length <= rest) return [];

  return [
    `Warning: that is more than everything else PAL loads at session start (about ${tokens(rest)} tokens). Retire the ones no longer needed: \`pal cli rule list --all\`, then \`pal cli rule retire <id>\`.`,
  ];
}

/** What a session of the project loads; outside a project, the everywhere rules alone. */
export function ruleSizeLines(project: ProjectNames | null): string[] {
  const here = project ? `, ${sizeOf(project)} in project ${project[0]}` : "";

  return [
    `Standing rules per session: ${sizeOf(null)} everywhere${here}`,
    ...heavierThanTheRest(project),
  ];
}
