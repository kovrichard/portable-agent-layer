/**
 * The session-status and entity-precheck judgments as System One questions, each with its caller's current request as the fallback.
 */

import type {
  JudgeAnswers,
  JudgeFallback,
  JudgeQuestion,
  JudgeRequest,
  JudgeState,
} from "../../inference/judgment";
import { parseExtraction } from "../../knowledge/entity-extraction";

type InferenceRequest = JudgeFallback["request"];

const SESSION_STATUS_QUESTION: JudgeQuestion = {
  type: "choice",
  instructions:
    "A session between a user and an AI assistant: `user_messages` are the user's latest messages, oldest first, and `last_reply` is the start and end of the assistant's last reply. Is the work in progress or completed?",
  criteria: {
    "in-progress":
      "work remains, or the last reply ends with a question or an offer that awaits the user's answer",
    completed: "nothing is left to do and the last reply does not wait for the user",
  },
};

const NAMES_ENTITY_QUESTION: JudgeQuestion = {
  type: "noul",
  instructions: "Does `messages` name a person or a company?",
  criteria: {
    true: "at least one individual or one organisation is mentioned by name",
    false:
      "no person or company is named; names of tools, products, programming languages and places do not count",
  },
};

function jsonOf(output: string): unknown {
  try {
    return JSON.parse(output);
  } catch {
    return undefined;
  }
}

function sessionStatusAnswers(output: string): JudgeAnswers | null {
  const parsed = jsonOf(output);
  if (typeof parsed !== "object" || parsed === null) return null;
  const status = (parsed as { status?: unknown }).status;
  if (status !== "in-progress" && status !== "completed") return null;

  return { status: { choice: status } };
}

function namesEntityAnswers(output: string): JudgeAnswers | null {
  if (jsonOf(output) === undefined) return null;

  return { names_entity: { noul: parseExtraction(output).length > 0 } };
}

function shadowJudgment(
  caller: string,
  state: JudgeState,
  questions: Record<string, JudgeQuestion>,
  request: InferenceRequest,
  parse: (output: string) => JudgeAnswers | null
): JudgeRequest {
  return {
    caller,
    state,
    questions,
    sessionId: request.sessionId,
    fallback: { request, parse },
  };
}

export function sessionStatusJudgment(
  userMessages: string,
  lastReply: string,
  request: InferenceRequest
): JudgeRequest {
  return shadowJudgment(
    "session-status",
    { user_messages: userMessages, last_reply: lastReply },
    { status: SESSION_STATUS_QUESTION },
    request,
    sessionStatusAnswers
  );
}

export function entityPrecheckJudgment(
  messages: string,
  request: InferenceRequest
): JudgeRequest {
  return shadowJudgment(
    "entity-precheck",
    { messages },
    { names_entity: NAMES_ENTITY_QUESTION },
    request,
    namesEntityAnswers
  );
}
