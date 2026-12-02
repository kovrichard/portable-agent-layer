/** Without the session: a forked Claude Code session copies earlier calls under a new session id. */
export function claudeCallKey(call: Record<string, unknown>): string {
  return [call.ts, call.model, call.inputTokens, call.outputTokens, call.cacheRead].join(
    "|"
  );
}
