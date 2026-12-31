/**
 * Renames a project. Its folder moves and its record takes the new name, with
 * the old one kept as an alias. Append-only logs keep the names they were
 * written under; readers resolve an alias to the current name.
 */

import { existsSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { appendEvent } from "../bronze/events";
import { readBindings } from "../core/project-bindings";
import { writeBindings } from "./bindings";
import { recordProjectTouch } from "./project-activity";
import { projectAliases, projectsDir } from "./project-aliases";
import { readProject, writeProject } from "./projects";

export type RenameOutcome = "renamed" | "missing" | "taken" | "invalid";

const SLUG = /^[a-z0-9_-]+$/;

function takenByAnother(name: string, current: string): boolean {
  const owner = projectAliases().get(name);
  if (owner !== undefined) return owner !== current;

  return existsSync(resolve(projectsDir(), name));
}

function moveBinding(from: string, to: string): void {
  const bindings = readBindings();
  if (!(from in bindings)) return;
  bindings[to] = bindings[from];
  delete bindings[from];
  writeBindings(bindings);
}

export function renameProject(
  from: string,
  to: string,
  at: Date = new Date()
): RenameOutcome {
  if (!SLUG.test(to)) return "invalid";
  const project = readProject(from);
  if (!project) return "missing";
  const current = project.name;
  if (to === current || takenByAnother(to, current)) return "taken";

  renameSync(resolve(projectsDir(), current), resolve(projectsDir(), to));
  moveBinding(current, to);
  const aliases = [...new Set([...(project.aliases ?? []), current])].filter(
    (alias) => alias !== to
  );
  writeProject({ ...project, name: to, aliases });
  recordProjectTouch(to, at);
  appendEvent(
    "project",
    { change: "renamed", from: current },
    { project: to, ts: at.toISOString() }
  );

  return "renamed";
}
