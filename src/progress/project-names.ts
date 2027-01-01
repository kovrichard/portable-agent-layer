/** Every name a project has had, so what was saved under a former one is still found. */

import type { ProjectNames } from "../opinions/adaptation-rules";
import { scopeOf } from "./progress-tree";
import { canonicalProjectName } from "./project-aliases";
import { readAllProjects } from "./projects";

/** Null when no project goes by that name. */
export function projectNames(name: string): ProjectNames | null {
  const current = canonicalProjectName(name);
  const project = readAllProjects().find((p) => p.name === current);

  return project ? [project.name, ...(project.aliases ?? [])] : null;
}

/** Of the project a folder belongs to, a linked worktree included. */
export const projectNamesAt = (cwd: string): ProjectNames | null =>
  projectNames(scopeOf(cwd));
