/**
 * The entity-precheck judgment as a System One question, with its caller's current request as the fallback.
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
