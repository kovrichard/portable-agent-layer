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

const COMMAND_KEYS = ["command", "commandLine", "CommandLine", "script"];

export function recordSecretGuard(payload: Record<string, unknown>): void {
  logQuietly("secret_guarded", () => {
    const call = normalizeToolUse(payload);
    if (!call) return;
    const verdict = guardSecrets({
      tool: call.toolName,
      command: stringIn(call.toolInput, COMMAND_KEYS) ?? undefined,
      filePath: stringIn(call.toolInput, FILE_TARGET_KEYS) ?? undefined,
    });
    if (!verdict) return;
    appendEvent(
      "secret_guarded",
      {
        mode: "shadow",
        tool: call.toolName,
        wouldAct: verdict.action,
        rule: verdict.rule,
      },
      { session: hookSessionId(payload) ?? null, content: { secret: verdict.secret } }
    );
  });
}
