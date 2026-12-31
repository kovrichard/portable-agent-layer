/**
 * Why an agent CLI exited non-zero, in one line. The agent's own JSON result
 * outranks its stderr, where Claude Code prints unrelated warnings first.
 */

interface AgentReply {
  result?: unknown;
  api_error_type?: unknown;
}

function agentReply(stdout: string): AgentReply | null {
  try {
    const parsed = JSON.parse(stdout) as unknown;

    return typeof parsed === "object" && parsed !== null ? (parsed as AgentReply) : null;
  } catch {
    return null;
  }
}

function firstLine(text: string): string | undefined {
  return text
    .split("\n")
    .find((line) => line.trim())
    ?.trim();
}

function modelArg(args: string[]): string | undefined {
  const at = args.indexOf("--model");

  return at >= 0 ? args[at + 1] : undefined;
}

const UNRECOGNIZED_MODEL = /unrecognized_model/;

function isUnknownModel(reply: AgentReply | null, stderr: string): boolean {
  return reply?.api_error_type === "not_found_error" || UNRECOGNIZED_MODEL.test(stderr);
}

export function spawnFailureReason(
  stdout: string,
  stderr: string,
  args: string[],
  code: number | null
): string {
  const reply = agentReply(stdout.trim());
  const said = typeof reply?.result === "string" ? reply.result : undefined;
  const model = modelArg(args);
  if (model && isUnknownModel(reply, stderr)) {
    const agentSays = said ? ` (${firstLine(said)})` : "";

    return `unknown model id "${model}": the agent does not know it or this account cannot use it${agentSays}`;
  }

  return (
    firstLine(said ?? "") ?? firstLine(stderr) ?? firstLine(stdout) ?? `exited ${code}`
  );
}
