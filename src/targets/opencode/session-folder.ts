/** Where an opencode session works, asked of opencode, and the session-start text for it. */

import { buildSystemReminder } from "../../context/context";
import { withoutProjectOpinions } from "../../context/project-opinions";
import { logDebug } from "../../core/log";

// 2027-01-02: the lookup is a local call, and the user's message waits for it.
const WAIT_MS = 1_000;

interface SessionFolder {
  cwd: string;
  /** False when opencode did not say, and `cwd` is only where the plugin loaded. */
  known: boolean;
}

/** Asked each time: one server has sessions of many folders, and a session can move. */
export async function findSessionFolder(
  ask: () => Promise<string | undefined>,
  pluginFolder: string
): Promise<SessionFolder> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<undefined>((done) => {
    timer = setTimeout(done, WAIT_MS, undefined);
  });

  try {
    const cwd = await Promise.race([ask(), tooLate]);
    if (cwd) return { cwd, known: true };
    logDebug("opencode:session.get", "opencode named no folder for the session");
  } catch (err) {
    logDebug("opencode:session.get", String(err));
  } finally {
    clearTimeout(timer);
  }

  return { cwd: pluginFolder, known: false };
}

/** Without a known folder no project's opinions are in it: they could be another project's. */
export function sessionStartText({ cwd, known }: SessionFolder, sessionId?: string) {
  const text = buildSystemReminder({ agent: "opencode", sessionId, cwd });

  return known ? text : withoutProjectOpinions(text, cwd);
}
