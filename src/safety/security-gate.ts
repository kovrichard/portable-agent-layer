/**
 * The gate's decision, separated from the process that carries it out.
 *
 * SecurityValidator is spawned, so nothing can import it and nothing measures
 * it — every rule about which tool names run a shell, which argument spells the
 * path, and what the agent is told was unreachable from a test. The decision
 * lives here instead; the entrypoint is left with stdin, stdout and the ledger.
 */

import { toolUseIdOf } from "../bronze/ledger-hook";
import {
  ANTIGRAVITY_WRITE_TOOLS,
  FILE_TARGET_KEYS,
  normalizeToolUse,
} from "../core/agent";
import { isSubagentPayload } from "../core/hook-payload";
import { logDebug } from "../core/log";
import { type RunToolCall, runModeRefusal } from "./run-mode-gate";
import { checkBashCommand, checkFilePath } from "./security";

/** beforeShellExecution (Cursor only) — flat, no tool-name wrapper. */
interface ShellExecInput {
  command: string;
  sandbox?: boolean;
}

export type SecurityInput = Record<string, unknown> | ShellExecInput;

export interface GateRefusal {
  tool: string;
  /** The file, or the directory a refused command would have run in. */
  target: string;
  /** Set only when a shell was refused: it has no file to name. */
  command?: string;
  /** Why, for the ledger. */
  reason: string;
  /** Why, in the words the agent is given — the two differ only by framing. */
  message: string;
  hookEventName?: string;
}

// A name this list misses is a command this hook waves through, so both sets mirror
// the tool names VS Code's own Copilot build ships in its shell and edit tool sets.
const SHELL_TOOLS = [
  "bash",
  "shell",
  "monitor",
  "powershell",
  "local_shell",
  "runinterminal",
  "run_in_terminal",
  "terminal",
  "execute_command",
  "run_command",
];

const FILE_WRITE_TOOLS = [
  "write",
  "edit",
  "multiedit",
  "write_file",
  "apply_patch",
  "applypatch",
  "create",
  "create_file",
  "createfile",
  "str_replace",
  "str_replace_editor",
  "insert",
  "insert_edit_into_file",
  "replace_string_in_file",
  "multi_replace_string_in_file",
  "replacestring",
  "edit_notebook_file",
  "notebookedit",
  ...ANTIGRAVITY_WRITE_TOOLS,
];

function isShellExec(input: SecurityInput): input is ShellExecInput {
  return !("tool_name" in input) && !("toolName" in input) && "command" in input;
}

/** First of `keys` present as a non-empty string — agents disagree on argument spelling. */
function firstStringArg(
  args: Record<string, unknown>,
  keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = args[key];
    if (typeof value === "string" && value.length > 0) return value;
  }

  return undefined;
}

/** Tool names that run a shell command, across every agent's naming. */
function runsShellCommand(toolName: string): boolean {
  return SHELL_TOOLS.includes(toolName.toLowerCase());
}

/** Tool names that write to a file, across every agent's naming. */
function writesFile(toolName: string): boolean {
  return FILE_WRITE_TOOLS.includes(toolName.toLowerCase());
}

/**
 * What the gate would do with this call, or null to let it through.
 *
 * `cwd` is passed rather than read so a test can pin the target of a refused
 * command, which has no file of its own to name.
 */
function runModeGateRefusal(
  call: RunToolCall,
  cwd: string,
  hookEventName?: string
): GateRefusal | null {
  const message = runModeRefusal(call, cwd);
  if (!message) return null;

  return {
    tool: call.tool,
    target: call.filePath ?? cwd,
    command: call.command,
    reason: "run mode",
    message,
    hookEventName,
  };
}

function shellExecRefusal(input: ShellExecInput, cwd: string): GateRefusal | null {
  const runRefusal = runModeGateRefusal({ tool: "shell", command: input.command }, cwd);
  if (runRefusal) return runRefusal;
  const reason = checkBashCommand(input.command);
  if (!reason) return null;

  return {
    tool: "shell",
    target: cwd,
    command: input.command,
    reason,
    message: `Blocked: ${reason}`,
  };
}

function logVerdictSoDeniedIsNotMistakenForSilent(
  command: string,
  reason: string | null
): void {
  const verdict = reason ? `BLOCK(${reason})` : "ALLOW";
  logDebug("SecurityValidator", `bashVerdict=${verdict} command=${command}`);
}

function shellCommandRefusal(
  toolUse: NonNullable<ReturnType<typeof normalizeToolUse>>,
  command: string,
  cwd: string
): GateRefusal | null {
  const reason = checkBashCommand(command);
  logVerdictSoDeniedIsNotMistakenForSilent(command, reason);

  if (!reason) return null;

  return {
    tool: toolUse.toolName,
    target: cwd,
    command,
    reason,
    message: `Blocked: ${reason}`,
    hookEventName: toolUse.hookEventName,
  };
}

function runCallOf(
  input: Record<string, unknown>,
  { toolName, toolInput }: NonNullable<ReturnType<typeof normalizeToolUse>>,
  command: string | undefined,
  filePath: string | undefined
): RunToolCall {
  return {
    tool: toolName,
    command: runsShellCommand(toolName) ? command : undefined,
    filePath: writesFile(toolName) ? filePath : undefined,
    bySubagent: isSubagentPayload(input),
    callId: toolUseIdOf(input) ?? undefined,
    isolation: firstStringArg(toolInput, ["isolation"]),
    agentType: firstStringArg(toolInput, ["subagent_type", "agent_type"]),
  };
}

export function decideRefusal(input: SecurityInput, cwd: string): GateRefusal | null {
  if (isShellExec(input)) return shellExecRefusal(input, cwd);

  const toolUse = normalizeToolUse(input);
  if (!toolUse) return null;

  // Each agent names its shell/write tools differently; log the real name so an
  // unrecognized one shows up here instead of silently skipping the check.
  logDebug(
    "SecurityValidator",
    `toolName=${toolUse.toolName} args=${Object.keys(toolUse.toolInput).join(",")}`
  );

  const command = firstStringArg(toolUse.toolInput, [
    "command",
    "commandLine",
    "CommandLine",
    "script",
  ]);
  const filePath = firstStringArg(toolUse.toolInput, FILE_TARGET_KEYS);
  const runRefusal = runModeGateRefusal(
    runCallOf(input, toolUse, command, filePath),
    cwd,
    toolUse.hookEventName
  );
  if (runRefusal) return runRefusal;

  if (runsShellCommand(toolUse.toolName) && command) {
    const shellRefusal = shellCommandRefusal(toolUse, command, cwd);
    if (shellRefusal) return shellRefusal;
  }

  if (writesFile(toolUse.toolName) && filePath) {
    const reason = checkFilePath(filePath);
    if (reason) {
      return {
        tool: toolUse.toolName,
        target: filePath,
        reason,
        message: reason,
        hookEventName: toolUse.hookEventName,
      };
    }
  }

  return null;
}
