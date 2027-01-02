/**
 * The opinions of the project a session is in. They are told to each session
 * instead of living in the opinions digest, which is one file for every project.
 */

import { sessionDir } from "../core/session-dir";
import { isEnabled } from "../core/settings";
import { projectOpinionsContext } from "../opinions/adaptation-rules";
import { projectNamesAt } from "../progress/project-names";

export function projectOpinions(cwd: string = sessionDir()): string {
  const names = isEnabled("opinions") ? projectNamesAt(cwd) : null;

  return names ? projectOpinionsContext(names) : "";
}

/** For text that outlives the session or reaches other projects. */
export function withoutProjectOpinions(reminder: string, cwd?: string): string {
  const section = projectOpinions(cwd);

  return section ? reminder.replace(`${section}\n`, "") : reminder;
}
