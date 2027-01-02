/**
 * The part of a hook's stdout its agent hands to the model. The rest is an order
 * to the agent's own program, such as a changed command or an approval. One
 * reader per agent, each from the hook docs AGENT_HOOKS.md links.
 */

import type { AgentType } from "./agent";

type Fields = Record<string, unknown>;

export interface HookOutput {
  agent: AgentType;
  event: string | null;
  stdout: string;
  /** The prompt a Copilot hook was handed, which its reply hands back with an addition. */
  transformedPrompt?: string | null;
}

type ReplyReader = (reply: Fields, output: HookOutput) => string[];

const fieldsOf = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {};

const textAt = (fields: Fields, key: string): string =>
  typeof fields[key] === "string" ? fields[key] : "";

/** A blocked prompt's reason goes to the user only. */
function claudeRefusal(reply: Fields, own: Fields, event: string | null): string {
  if (event === "UserPromptSubmit") return "";

  if (own.permissionDecision === "deny") return textAt(own, "permissionDecisionReason");

  return reply.decision === "block" ? textAt(reply, "reason") : "";
}

const claudeReply: ReplyReader = (reply, { event }) => {
  const own = fieldsOf(reply.hookSpecificOutput);

  return [textAt(own, "additionalContext"), claudeRefusal(reply, own, event)];
};

const cursorReply: ReplyReader = (reply, { event }) => [
  event === "beforeSubmitPrompt" ? "" : textAt(reply, "additional_context"),
  reply.permission === "deny" ? textAt(reply, "agent_message") : "",
  textAt(reply, "followup_message"),
];

function addedToPrompt(reply: Fields, prompt: string): string {
  const handedBack = textAt(reply, "modifiedTransformedPrompt");

  return handedBack.startsWith(prompt) ? handedBack.slice(prompt.length) : handedBack;
}

const copilotReply: ReplyReader = (reply, { transformedPrompt }) => [
  textAt(reply, "additionalContext"),
  reply.permissionDecision === "deny" ? textAt(reply, "permissionDecisionReason") : "",
  reply.decision === "block" ? textAt(reply, "reason") : "",
  addedToPrompt(reply, transformedPrompt ?? ""),
];

const antigravityReply: ReplyReader = (reply) => [
  ...(Array.isArray(reply.injectSteps) ? reply.injectSteps : []).map((step) =>
    textAt(fieldsOf(step), "userMessage")
  ),
  textAt(reply, "reason"),
];

const REPLY_READERS: Record<AgentType, ReplyReader> = {
  claude: claudeReply,
  vscode: claudeReply,
  codex: claudeReply,
  cursor: cursorReply,
  copilot: copilotReply,
  antigravity: antigravityReply,
  opencode: () => [],
};

const PLAIN_TEXT_AGENTS: ReadonlySet<string> = new Set<AgentType>(["claude", "codex"]);
const PLAIN_TEXT_EVENTS: ReadonlySet<string> = new Set([
  "SessionStart",
  "UserPromptSubmit",
]);

const passesPlainText = (agent: string, event: string | null) =>
  PLAIN_TEXT_AGENTS.has(agent) && event !== null && PLAIN_TEXT_EVENTS.has(event);

/** Claude Code swaps a longer text for a preview and the path of a file holding it. */
const CLAUDE_TEXT_CAP = 10_000;
const CLAUDE_PREVIEW = 2_000;

export const charsRead = (agent: string, length: number) =>
  agent === "claude" && length > CLAUDE_TEXT_CAP ? CLAUDE_PREVIEW : length;

function replyIn(stdout: string): Fields {
  try {
    return fieldsOf(JSON.parse(stdout));
  } catch {
    return {};
  }
}

function modelTexts(output: HookOutput): string[] {
  const text = output.stdout.trim();
  if (text.startsWith("{") && text.endsWith("}"))
    return REPLY_READERS[output.agent](replyIn(text), output);

  return passesPlainText(output.agent, output.event) ? [output.stdout] : [];
}

export const modelChars = (output: HookOutput): number =>
  modelTexts(output).reduce((sum, t) => sum + charsRead(output.agent, t.length), 0);

const POST_TOOL_ENVELOPE = JSON.stringify({
  hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: "" },
}).length;

const STOP_ENVELOPE = JSON.stringify({
  decision: "block",
  reason: "",
  hookSpecificOutput: { hookEventName: "Stop", decision: "block", reason: "" },
}).length;

/** A stop printed either its reason, twice in one reply, or a tab title shorter than that reply. */
const stopReasonChars = (printed: number) =>
  Math.max(0, Math.round((printed - STOP_ENVELOPE) / 2));

/**
 * The model's share of a run recorded before PAL kept it, from the one shape PAL
 * printed for that event; null where a reply could also steer the program.
 */
export function modelCharsOfPrinted(
  agent: string,
  event: string | null,
  printed: number
): number | null {
  if (printed === 0) return 0;

  if (agent !== "claude") return null;

  if (event === "PostToolUse")
    return charsRead(agent, Math.max(0, printed - POST_TOOL_ENVELOPE));

  if (event === "Stop") return charsRead(agent, stopReasonChars(printed));

  return passesPlainText(agent, event) ? charsRead(agent, printed) : null;
}
