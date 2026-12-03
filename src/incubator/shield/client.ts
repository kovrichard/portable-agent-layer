import type { Question } from "./questions";

export type TypeSafeBackend = {
  provider: "typesafe";
  apiKey?: string;
  model?: string;
  baseUrl?: string;
};

export type NoulAnswer = { type: "noul"; noul: number };
export type ChoiceAnswer = {
  type: "choice";
  choice: string;
  confidence: number;
  probabilities: Record<string, number>;
};
type Answers = Record<string, NoulAnswer | ChoiceAnswer>;
export type Usage = { input_tokens: number; output_tokens: number };
export type Reply = { answers: Answers; model: string; usage: Usage };
export type Assets = Record<
  string,
  { type: "image"; format: string; data_base64: string }
>;

export class ShieldError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = "ShieldError";
  }
}

function apiKeyOf(backend: TypeSafeBackend): string {
  const key = backend.apiKey ?? process.env.TYPESAFE_API_KEY;
  if (!key)
    throw new ShieldError(
      "Missing TypeSafe API key: pass it in the backend options or set TYPESAFE_API_KEY"
    );

  return key;
}

// 2026-12-03: TypeSafe returns 429 when rate limited and 529 when overloaded. https://docs.typesafe.ai/api.md
const RETRYABLE = new Set([429, 529]);
const MAX_RETRIES = 5;
const MAX_WAIT_MS = 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelayMs(response: Response, attempt: number): number {
  const seconds = Number(response.headers.get("retry-after"));
  const told = seconds > 0 ? seconds * 1000 : 0;

  return Math.min(told || 500 * 2 ** attempt, MAX_WAIT_MS);
}

export async function askModel(
  state: unknown,
  questions: Record<string, Question>,
  backend: TypeSafeBackend,
  doFetch: typeof fetch = fetch,
  assets?: Assets
): Promise<Reply> {
  const url = `${backend.baseUrl ?? "https://api.typesafe.ai"}/v1/systemone`;
  const body = JSON.stringify({
    model: backend.model ?? "jev-latest",
    state,
    questions,
    ...(assets && { assets }),
  });
  const headers = {
    Authorization: `Bearer ${apiKeyOf(backend)}`,
    "Content-Type": "application/json",
    // 2026-12-03: a request carrying an image must opt in with this header. https://docs.typesafe.ai/images.md
    ...(assets && { "TypeSafe-Danger-Zone-Images": "true" }),
  };

  for (let attempt = 0; ; attempt++) {
    const response = await doFetch(url, { method: "POST", headers, body });

    if (RETRYABLE.has(response.status) && attempt < MAX_RETRIES) {
      await sleep(retryDelayMs(response, attempt));
      continue;
    }

    if (!response.ok)
      throw new ShieldError(
        `typesafe ${response.status}: ${await response.text()}`,
        response.status
      );

    return (await response.json()) as Reply;
  }
}
