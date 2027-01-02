/**
 * UserPromptSubmit handler: a model labels how the message reacts to the reply
 * before it, and the labelled turn is stored.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { logError } from "../../core/log";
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

/** The session's last reply as the stop hook cached it, or "" when there is none to read. */
function lastResponse(sessionId: string): string {
  try {
    const cached = readFileSync(resolve(paths.state(), "last-responses.json"), "utf-8");
    const bySession = JSON.parse(cached) as Record<string, { response?: string }>;

    return bySession[sessionId]?.response ?? "";
  } catch {
    return "";
  }
}

async function labelReaction(reply: string, message: string, sessionId: string) {
  return reactionLabelOf(await judge(reactionJudgment(reply, message, sessionId)));
}

async function checkCorrection(reply: string, message: string, sessionId: string) {
  return correctionCheckOf(
    await judge(correctionCheckJudgment(reply, message, sessionId))
  );
}

async function labelCorrectionKind(
  reply: string,
  message: string,
  issue: string,
  sessionId: string
) {
  return correctionKindOf(
    await judge(correctionKindJudgment(reply, message, issue, sessionId))
  );
}

/** Background mode: label the reaction, check a possible correction, name a confirmed one's kind, store the turn, and look for a rule when that kind is due. */
async function labelAndStore(
  message: string,
  reply: string,
  sessionId: string,
  sentAt: Date
): Promise<void> {
  try {
    const first = await labelReaction(reply, message, sessionId);
    const check = needsCorrectionCheck(first)
      ? await checkCorrection(reply, message, sessionId)
      : null;
    const turn = turnFromLabels(
      { session: sessionId, message, replyEnd: reply },
      settledLabel(first, check),
      check
    );
    const kind = needsCorrectionKind(turn)
      ? await labelCorrectionKind(reply, message, turn.issue, sessionId)
      : null;

    if (turn) appendTurn(withCorrectionKind(turn, kind), sentAt);

    if (turn?.confirmed) await draftRuleWhenDue(sessionId);
  } catch (err) {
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
  if (!sessionId) return;
  const message = stripInjectedTags(prompt);
  const reply = replyEnd(lastResponse(sessionId));
  if (!reply || !isLabelled(message) || !canInfer()) return;

  // claude --print has 3-5s of cold start, too slow for UserPromptSubmit.
  // The reply is read here, before the turn's own reply can replace it in the cache.
  spawnDetachedInference(
    import.meta.filename,
    [
      "--sentiment",
      sessionId,
      Buffer.from(message).toString("base64"),
      Buffer.from(reply).toString("base64"),
      sentAt.toISOString(),
    ],
    "reaction"
  );
}

const decode = (base64: string) => Buffer.from(base64, "base64").toString("utf-8");

/** Labels what captureReaction handed over, in the order it hands it over.
 *  @lintignore exported for test/reaction-labelling.spawn.test.ts */
export async function labelHandedOver(args: string[]): Promise<void> {
  const [session, message, reply, sentAt] = args;
  await labelAndStore(decode(message), decode(reply), session, new Date(sentAt));
}

if (process.argv[2] === "--sentiment") {
  await labelHandedOver(process.argv.slice(3));
  process.exit(0);
}
