/**
 * The honeytokens in shadow: every tool call that names a decoy's file, carries
 * its key material or gets it back is logged, and nothing is refused.
 */

import { appendEvent, logQuietly } from "../bronze/events";
import { FILE_TARGET_KEYS, normalizeToolUse } from "../core/agent";
import { hookSessionId } from "../core/hook-payload";
import { type Honeytoken, honeytokenTouches } from "../incubator/shield";
import { stringIn } from "../usage/call-traits";
import { resultOf } from "../usage/tool-events";
import { plantedHoneytokens } from "./honeytokens";
import { COMMAND_KEYS } from "./secret-guard-shadow";

function textOf(value: unknown): string | undefined {
  if (value === undefined) return undefined;

  return typeof value === "string" ? value : JSON.stringify(value);
}

export function honeytokenEvents(payload: Record<string, unknown>, tokens: Honeytoken[]) {
  const call = normalizeToolUse(payload);
  if (!call || tokens.length === 0) return [];
  const touches = honeytokenTouches(
    {
      filePath: stringIn(call.toolInput, FILE_TARGET_KEYS) ?? undefined,
      command: stringIn(call.toolInput, COMMAND_KEYS) ?? undefined,
      input: JSON.stringify(call.toolInput),
      result: textOf(resultOf(payload)),
    },
    tokens
  );

  return touches.map(({ token, how }) => ({
    fields: { mode: "shadow", tool: call.toolName, kind: token.kind, how },
    session: hookSessionId(payload) ?? null,
    content: { token: token.id, path: token.path },
  }));
}

export function recordHoneytokenTouch(payload: Record<string, unknown>): void {
  logQuietly("honeytoken_touched", () => {
    for (const { fields, session, content } of honeytokenEvents(
      payload,
      plantedHoneytokens()
    ))
      appendEvent("honeytoken_touched", fields, { session, content });
  });
}
