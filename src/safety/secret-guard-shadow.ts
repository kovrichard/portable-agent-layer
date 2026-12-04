/**
 * The shield's secret guard in shadow: every tool call that touches a credential
 * file is logged with what the guard would do, and nothing is refused. Its
 * verdicts are backtested in bronze before the guard may deny.
 */

import { appendEvent, logQuietly } from "../bronze/events";
import { FILE_TARGET_KEYS, normalizeToolUse } from "../core/agent";
import { hookSessionId } from "../core/hook-payload";
import { guardSecrets } from "../incubator/shield";
import { stringIn } from "../usage/call-traits";

export const COMMAND_KEYS = ["command", "commandLine", "CommandLine", "script"];

interface GuardEvent {
  fields: Record<string, unknown>;
  session: string | null;
  secret: string;
}

/** What the call would log: nothing when it touches no credential file. */
export function secretGuardEvents(payload: Record<string, unknown>): GuardEvent[] {
  const call = normalizeToolUse(payload);
  const verdict =
    call &&
    guardSecrets({
      tool: call.toolName,
      command: stringIn(call.toolInput, COMMAND_KEYS) ?? undefined,
      filePath: stringIn(call.toolInput, FILE_TARGET_KEYS) ?? undefined,
    });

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
          secret: verdict.secret,
        },
      ]
    : [];
}

export function recordSecretGuard(payload: Record<string, unknown>): void {
  logQuietly("secret_guarded", () => {
    for (const { fields, session, secret } of secretGuardEvents(payload))
      appendEvent("secret_guarded", fields, { session, content: { secret } });
  });
}
