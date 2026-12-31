/**
 * Hook: session end — the moment PAL updates itself.
 *
 * Claude's SessionEnd, Codex's SessionEnd and Copilot's sessionEnd run it when a
 * session is done. opencode has no session-end event and calls the same library
 * function from its plugin when the server is disposed. Cursor runs sessionEnd
 * after its shell host is gone, so it gets none: its stop hook copies its
 * transcripts and the start rescue updates it.
 *
 * Closing is the right moment because the work is over: the reinstall cannot
 * rewrite the config of a session still in use, and opening PAL costs nothing.
 */

import { isPalSpawnedInference } from "../core/spawn-guard";
import { recordHookRunOnExit } from "../usage/hook-run";
import { duplicatesCursorHooks } from "./lib/cursor-shadow";
import { closeSession, type SessionCloseInput } from "./lib/session-close";
import { readStdinJSON } from "./lib/stdin";

recordHookRunOnExit();

if (isPalSpawnedInference()) process.exit(0);

if (duplicatesCursorHooks()) process.exit(0);

closeSession(await readStdinJSON<SessionCloseInput>());
