/**
 * Labels what the user meant by an answer in their own words, right after the
 * question was answered; a dismissed question waits for the user's next message
 * in its session. Every label lands in bronze and nothing acts on it.
 */

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { logQuietly } from "../../bronze/events";
import { toolUseIdOf } from "../../bronze/ledger-hook";
import { normalizeToolUse } from "../../core/agent";
import { hookSessionId } from "../../core/hook-payload";
import { paths } from "../../core/paths";
import { isPalSpawnedInference } from "../../core/spawn-guard";
import { spawnDetachedInference } from "../../inference/detached-inference";
import { canInfer } from "../../inference/inference";
import { judge } from "../../inference/judge";
import type { JudgeResult } from "../../inference/judgment";
import {
  type AnsweredQuestion,
  type AnswerLabel,
  answerLabelJudgment,
  asAnswerLabel,
  parseAnswerLabel,
  recordAnswerLabel,
  ruleLabel,
} from "../../opinions/answer-label";

interface LabelDeps {
  spawn: typeof spawnDetachedInference;
  canInfer: () => boolean;
}

const DEFAULT_DEPS: LabelDeps = { spawn: spawnDetachedInference, canInfer };

/** What Claude Code puts in `answers` when the user typed a message instead of answering. */
const SENT_A_MESSAGE = "[User did not answer this question";

type Unanswered = Omit<AnsweredQuestion, "words" | "source">;

/** What Claude Code sends: every question has its text and labelled options; `answers` is missing when none was given. */
interface AskedInput {
  questions: { question: string; options: { label: string }[] }[];
  answers?: Record<string, string>;
}

/** Each question of an answered AskUserQuestion call: own words to label now, the rest to label from the next message. */
export function sortAnswers(
  toolUseId: string,
  input: AskedInput
): { ownWords: AnsweredQuestion[]; unanswered: Unanswered[] } {
  const ownWords: AnsweredQuestion[] = [];
  const unanswered: Unanswered[] = [];

  input.questions.forEach((asked, index) => {
    const options = asked.options.map((o) => o.label);
    const recommended = options.find((label) => /\(recommended\)/i.test(label)) ?? null;
    const base = { toolUseId, index, question: asked.question, options, recommended };
    const words = input.answers?.[asked.question] ?? "";

    if (!words || words.startsWith(SENT_A_MESSAGE)) unanswered.push(base);
    else if (!words.split(", ").every((part) => options.includes(part)))
      ownWords.push({ ...base, words, source: "answer" });
  });

  return { ownWords, unanswered };
}

function jsonOr<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

const pendingFile = (session: string) =>
  resolve(paths.state(), `answer-label-pending-${session.replace(/[^\w-]/g, "_")}.json`);

function labelOrJudge(
  asked: AnsweredQuestion,
  session: string | null,
  deps: LabelDeps
): void {
  const label = ruleLabel(asked.words, asked.recommended);
  if (label) {
    recordAnswerLabel(asked, label, "rule", session);

    return;
  }

  if (!deps.canInfer()) return;
  deps.spawn(
    import.meta.filename,
    [
      "--answer-label",
      session ?? "",
      Buffer.from(JSON.stringify(asked)).toString("base64"),
    ],
    "answer-label"
  );
}

/** The post-tool handler: label own words now, park a dismissed question for the next message. */
export function queueAnswerLabels(
  payload: Record<string, unknown> | null,
  deps: LabelDeps = DEFAULT_DEPS
): void {
  if (isPalSpawnedInference()) return;
  logQuietly("answer_labelled", () => {
    const call = normalizeToolUse(payload);
    const toolUseId = payload && toolUseIdOf(payload);
    if (!payload || call?.toolName !== "AskUserQuestion" || !toolUseId) return;
    const session = hookSessionId(payload) ?? null;
    const input = call.toolInput as unknown as AskedInput;
    const { ownWords, unanswered } = sortAnswers(toolUseId, input);

    for (const asked of ownWords) labelOrJudge(asked, session, deps);

    if (session && unanswered.length > 0)
      writeFileSync(pendingFile(session), JSON.stringify(unanswered));
  });
}

/** The prompt handler: a question dismissed earlier in the session is labelled from this message. */
export function labelPendingAnswers(
  prompt: string,
  sessionId: string | undefined,
  deps: LabelDeps = DEFAULT_DEPS
): void {
  if (!sessionId || !existsSync(pendingFile(sessionId))) return;
  const pending = jsonOr<Unanswered[]>(readFileSync(pendingFile(sessionId), "utf-8"), []);
  rmSync(pendingFile(sessionId));

  for (const asked of pending)
    labelOrJudge({ ...asked, words: prompt, source: "next-prompt" }, sessionId, deps);
}

/** System One's choice when it answered, else the fallback's JSON. */
export function labelOf(result: JudgeResult): AnswerLabel | null {
  const answer = result.answers?.label;

  return answer && "choice" in answer
    ? asAnswerLabel(answer.choice)
    : parseAnswerLabel(result.fallbackOutput);
}

export async function judgeAnswer(
  asked: AnsweredQuestion,
  sessionId?: string,
  deps?: Parameters<typeof judge>[1]
): Promise<void> {
  const label = labelOf(await judge(answerLabelJudgment(asked, sessionId), deps));
  if (label) recordAnswerLabel(asked, label, "judge", sessionId ?? null);
}

if (process.argv[2] === "--answer-label") {
  const job = Buffer.from(process.argv[4] ?? "", "base64").toString("utf-8");
  const asked = jsonOr<AnsweredQuestion | null>(job, null);
  if (asked) await judgeAnswer(asked, process.argv[3] || undefined);

  process.exit(0);
}
