/** Where a standing rule applies, as the user names it and as it is printed back. */

import type {
  AdaptationRule,
  ProjectNames,
  RuleScope,
} from "../opinions/adaptation-rules";
import { canonicalProjectName } from "../progress/project-aliases";
import { projectNames, projectNamesAt } from "../progress/project-names";
import { UsageError } from "../tools/lib/command";

function projectHere(): ProjectNames {
  const here = projectNamesAt(process.cwd());
  if (here) return here;

  throw new UsageError(
    "this folder belongs to no project; name one with --project <slug> (`pal cli project list`)"
  );
}

function projectNamed(slug: string): ProjectNames {
  const named = projectNames(slug);
  if (named) return named;

  throw new UsageError(
    `no project is named ${slug}; \`pal cli project list\` shows them`
  );
}

/** The project `--project` asks for: the named one, or this folder's when it stands alone. */
export const askedProject = (slug: string): ProjectNames =>
  slug === "" ? projectHere() : projectNamed(slug);

/** Exactly one of the two places a rule can be moved to. */
export function askedScope(slug: string | undefined, everywhere: boolean): RuleScope {
  if (everywhere === (slug !== undefined))
    throw new UsageError("give --project <slug> or --everywhere, one of the two");

  return slug === undefined ? null : askedProject(slug);
}

const currentProject = ({ project }: AdaptationRule): string | null =>
  project === undefined ? null : canonicalProjectName(project);

export function scopeName(rule: AdaptationRule): string {
  const project = currentProject(rule);
  if (project === null) return "everywhere";

  return projectNames(project)
    ? `project ${project}`
    : `project ${project}, which no longer exists, so this steers nowhere`;
}

export function appliesWhere(rule: AdaptationRule): string {
  const project = currentProject(rule);

  return project === null ? "applies everywhere" : `applies in project ${project} only`;
}
