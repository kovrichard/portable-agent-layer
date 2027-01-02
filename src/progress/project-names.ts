/** Every name a project has had, so what was saved under a former one is still found. */

import type { ProjectNames, RuleScope } from "../opinions/adaptation-rules";
import { scopeOf } from "./progress-tree";
import { canonicalProjectName } from "./project-aliases";
import { readAllProjects } from "./projects";

/** Null when no project goes by that name. */
export function projectNames(name: string): ProjectNames | null {
  const current = canonicalProjectName(name);
  const project = readAllProjects().find((p) => p.name === current);

  return project ? [project.name, ...(project.aliases ?? [])] : null;
}

/** Where a rule applies, under every name its project has had. */
export const scopeOfRule = ({ project }: { project?: string }): RuleScope =>
  project === undefined ? null : (projectNames(project) ?? [project]);

/** For showing a rule, which keeps the name its project had when it was saved. */
export const withCurrentProject = <R extends { project?: string }>(rule: R): R =>
  rule.project === undefined
    ? rule
    : { ...rule, project: canonicalProjectName(rule.project) };

/** Of the project a folder belongs to, a linked worktree included. */
export const projectNamesAt = (cwd: string): ProjectNames | null =>
  projectNames(scopeOf(cwd));
