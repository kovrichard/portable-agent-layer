/**
 * UserPromptSubmit handler: a model labels how the message reacts to the reply
 * before it, and the labelled turn is stored.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { paths } from "../../core/paths";
import { isSystemText, stripInjectedTags } from "../../core/prompt-text";
import { spawnDetachedInference } from "../../inference/detached-inference";
import { canInfer } from "../../inference/inference";
import { judge } from "../../inference/judge";
import { appendTurn } from "../../opinions/adaptation-turns";
import { needsCorrectionKind, withCorrectionKind } from "../../opinions/correction-kind";
import { replyEnd } from "../../opinions/interaction-samples";
import {
  correctionCheckJudgment,
  correctionCheckOf,
  correctionKindJudgment,
  correctionKindOf,
  reactionJudgment,
  reactionLabelOf,
} from "../../opinions/reaction-judgments";
import {
  needsCorrectionCheck,
  settledLabel,
  turnFromLabels,
} from "../../opinions/reaction-label";
import { draftRuleWhenDue } from "./rule-draft";

/** Read cached last assistant response (written by StopOrchestrator), looked up by session */
function getLastResponse(sessionId?: string): string {
  try {
    const cachePath = resolve(paths.state(), "last-responses.json");
    if (!existsSync(cachePath)) return "";
    const cache = JSON.parse(readFileSync(cachePath, "utf-8")) as Record<
      string,
      { response?: string }
    >;
    if (sessionId && cache[sessionId]) {
      return cache[sessionId].response ?? "";
    }

    // No session match — return empty rather than wrong context
    return "";
  } catch {
    /* non-critical */
  }

  return "";
}

async function labelReaction(reply: string, message: string, sessionId?: string) {
  return reactionLabelOf(await judge(reactionJudgment(reply, message, sessionId)));
}

async function checkCorrection(reply: string, message: string, sessionId?: string) {
  return correctionCheckOf(
    await judge(correctionCheckJudgment(reply, message, sessionId))
  );
}

async function labelCorrectionKind(
  reply: string,
  message: string,
  issue: string,
  sessionId?: string
) {
  return correctionKindOf(
    await judge(correctionKindJudgment(reply, message, issue, sessionId))
  );
}

/** Background mode: label the reaction, check a possible correction, name a confirmed one's kind, store the turn, and look for a rule when that kind is due. */
async function labelAndStore(
  message: string,
  reply: string,
  sessionId: string | undefined,
  sentAt: Date
): Promise<void> {
  try {
    const first = await labelReaction(reply, message, sessionId);
    const check = needsCorrectionCheck(first)
      ? await checkCorrection(reply, message, sessionId)
      : null;
    const turn = turnFromLabels(
      { session: sessionId ?? "", message, replyEnd: reply },
      settledLabel(first, check),
      check
    );
    const kind = needsCorrectionKind(turn)
      ? await labelCorrectionKind(reply, message, turn.issue, sessionId)
      : null;

    if (turn) appendTurn(withCorrectionKind(turn, kind), sentAt);

    if (turn?.confirmed) await draftRuleWhenDue(sessionId);
  } catch (err) {
    const { logError } = await import("../../core/log");
    logError("reaction:child", err);
  }
}

function isLabelled(message: string): boolean {
  if (isSystemText(message)) return false;

  if (message.length < 5 || message.length > 500) return false;

  return !/^[/$`{]/.test(message) && !message.includes("\n\n");
}

export function captureReaction(
  prompt: string,
  sessionId?: string,
  sentAt: Date = new Date()
): void {
  const message = stripInjectedTags(prompt).trim();
  const reply = replyEnd(getLastResponse(sessionId));
  if (!reply || !isLabelled(message) || !canInfer()) return;

  // claude --print has 3-5s of cold start, too slow for UserPromptSubmit.
  // The reply is read here, before the turn's own reply can replace it in the cache.
  spawnDetachedInference(
    import.meta.filename,
    [
      "--sentiment",
      sessionId ?? "",
      Buffer.from(message).toString("base64"),
      Buffer.from(reply).toString("base64"),
      sentAt.toISOString(),
    ],
    "reaction"
  );
}

// Background reaction entry point
if (process.argv[2] === "--sentiment") {
  const sid = process.argv[3];
  const msgB64 = process.argv[4];
  const replyB64 = process.argv[5];
  if (msgB64 && replyB64) {
    const decode = (b64: string) => Buffer.from(b64, "base64").toString("utf-8");
    const sentAt = new Date(process.argv[6] ?? "");
    await labelAndStore(
      decode(msgB64),
      decode(replyB64),
      sid === "" ? undefined : sid,
      Number.isNaN(sentAt.getTime()) ? new Date() : sentAt
    );
  }

  process.exit(0);
}
