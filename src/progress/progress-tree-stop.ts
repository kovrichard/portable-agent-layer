import { hookSessionId, type StopTurnPayload } from "../core/hook-payload";
import { sessionDir } from "../core/session-dir";
import { progressSession } from "./progress-session";
import { attachGitProgress } from "./progress-tree-git";

function shellCwdOf(payload: StopTurnPayload): string {
  return typeof payload.cwd === "string" && payload.cwd !== ""
    ? payload.cwd
    : process.cwd();
}

export function stopProgressTree(payload: StopTurnPayload | null): void {
  if (!payload) return;
  attachGitProgress(
    sessionDir(),
    undefined,
    undefined,
    progressSession(hookSessionId(payload)),
    shellCwdOf(payload)
  );
}
