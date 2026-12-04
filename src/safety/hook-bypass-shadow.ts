/**
 * The shield's hook-bypass guard in shadow: every shell command that skips or
 * switches off git hooks is logged with what the guard would do, and nothing is
 * refused. Its verdicts are backtested in bronze before the guard may deny.
 */

import { appendEvent, logQuietly } from "../bronze/events";
import { normalizeToolUse } from "../core/agent";
import { hookSessionId } from "../core/hook-payload";
import { guardHookBypass } from "../incubator/shield";
import { stringIn } from "../usage/call-traits";
import { COMMAND_KEYS } from "./secret-guard-shadow";

interface BypassEvent {
  fields: Record<string, unknown>;
  session: string | null;
  command: string;
}

/** What the call would log: nothing when it leaves git hooks alone. */
export function hookBypassEvents(payload: Record<string, unknown>): BypassEvent[] {
  const call = normalizeToolUse(payload);
  if (!call) return [];
  const command = stringIn(call.toolInput, COMMAND_KEYS) ?? "";
  const verdict = guardHookBypass(command);

  return verdict
    ? [
        {
          fields: {
            mode: "shadow",
            tool: call.toolName,
            wouldAct: verdict.action,
            rule: verdict.rule,
          },
          session: hookSessionId(payload) ?? null,
          command,
        },
      ]
    : [];
}

export function recordHookBypassGuard(payload: Record<string, unknown>): void {
  logQuietly("hook_bypass_guarded", () => {
    for (const { fields, session, command } of hookBypassEvents(payload))
      appendEvent("hook_bypass_guarded", fields, { session, content: { command } });
  });
}
