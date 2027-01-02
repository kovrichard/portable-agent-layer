/** What the last session of each project worked on, read from the progress tree. */

import { readEvents } from "./progress-tree";
import { isSomeonesWork } from "./progress-tree-touch";

/** Reads the log once; the note PAL copies at a session's end tells where that session was. */
export function lastWorkedOnTitles(): (project: string) => string | undefined {
  const titles = new Map<string, string>();
  const last = new Map<string, string>();

  for (const event of readEvents()) {
    const item = `${event.scope} ${event.node}`;

    if (event.type === "open") titles.set(item, event.title);

    if (isSomeonesWork(event) || event.type === "stopped") last.set(event.scope, item);
  }

  return (project) => titles.get(last.get(project) ?? "");
}
