/**
 * The fields each agent's prompt and stop hooks use for the same things.
 * Claude Code, Codex and VS Code send snake_case, the Copilot CLI camelCase, and
 * Cursor names the session `conversation_id` and hands its final reply to
 * `afterAgentResponse` as `text`. Antigravity names it `conversationId`, and
 * runs its hooks from the plugin folder, naming the workspace in `workspacePaths`;
 * Cursor runs user hooks from ~/.cursor and names it in `workspace_roots`.
 */

import { existsSync } from "node:fs";

export interface HookTurnPayload {
  session_id?: string;
  sessionId?: string;
  conversation_id?: string;
  conversationId?: string;
  last_assistant_message?: string | null;
  lastAssistantMessage?: string | null;
  text?: string;
}

export interface StopTurnPayload extends HookTurnPayload {
  cwd?: string;
  transcript_path?: string | null;
  transcriptPath?: string | null;
  stop_hook_active?: boolean;
  loop_count?: number;
  executionNum?: number;
}

export function hookSessionId(payload: HookTurnPayload | null | undefined) {
  return (
    payload?.session_id ??
    payload?.sessionId ??
    payload?.conversation_id ??
    payload?.conversationId
  );
}

/** Claude Code gives a subagent's hooks the main session's id and transcript; only `agent_id` tells them apart. */
export function subagentIdOf(payload: object | null | undefined): string | null {
  const { agent_id } = (payload ?? {}) as { agent_id?: unknown };

  return typeof agent_id === "string" && agent_id !== "" ? agent_id : null;
}

export function isSubagentPayload(payload: object | null | undefined): boolean {
  return subagentIdOf(payload) !== null;
}

/** The subagents Claude Code says are still going, which its Stop and SubagentStop carry; null when a payload does not say. */
export function runningSubagentsOf(payload: object | null | undefined): string[] | null {
  const { background_tasks } = (payload ?? {}) as { background_tasks?: unknown };
  if (!Array.isArray(background_tasks)) return null;

  return background_tasks.flatMap((task: { id?: unknown; type?: unknown } | null) =>
    task?.type === "subagent" && typeof task.id === "string" ? [task.id] : []
  );
}

interface WorkspacePayload {
  workspacePaths?: unknown;
  workspace_roots?: unknown;
}

function workspaceList(payload: object | null | undefined): unknown {
  const named = (payload ?? {}) as WorkspacePayload;

  return named.workspacePaths ?? named.workspace_roots ?? null;
}

function declaredWorkspace(payload: object | null | undefined): string | null {
  const paths = workspaceList(payload);
  const first = Array.isArray(paths) ? paths[0] : undefined;

  return typeof first === "string" && existsSync(first) ? first : null;
}

/**
 * Run the rest of the hook from the workspace the payload names, so everything
 * that reads the project from the working directory sees the user's project.
 */
export function enterHookWorkspace(payload: object | null | undefined): void {
  const workspace = declaredWorkspace(payload);
  if (workspace) process.chdir(workspace);
}

export function hookFinalReply(payload: HookTurnPayload | null | undefined) {
  return (
    payload?.last_assistant_message ??
    payload?.lastAssistantMessage ??
    payload?.text ??
    undefined
  );
}
