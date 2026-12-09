/**
 * One System One judgment for the eval: reads { state, questions } as JSON on
 * stdin, asks the model the settings pin (Jev by default) through the adapter
 * judge() uses, and prints each answer as a plain value: a choice's label, a
 * noul's boolean, a score's number.
 */
import { withPalEnv } from "../../src/core/pal-env";
import { systemOneSettings } from "../../src/core/settings";
import { JUDGE_ADAPTERS } from "../../src/inference/judge";
import type { JudgeAnswers } from "../../src/inference/judgment";

const TIMEOUT_MS = 60_000;

function plainValue(answer: JudgeAnswers[string]): string | boolean | number {
  if ("choice" in answer) return answer.choice;

  return "noul" in answer ? answer.noul : answer.score;
}

const plain = (answers: JudgeAnswers) =>
  Object.fromEntries(Object.entries(answers).map(([key, a]) => [key, plainValue(a)]));

const settings = systemOneSettings();
const adapter = JUDGE_ADAPTERS[settings?.provider ?? "typesafe"];
const env = withPalEnv();
const apiKey = adapter?.keyNames.map((name) => env[name]).find(Boolean);
if (!adapter || !apiKey) {
  console.error("No System One provider or key: set systemOne.provider and its API key");
  process.exit(1);
}

const { state, questions } = JSON.parse(await Bun.stdin.text());
const reply = await adapter.ask({
  model: settings?.model ?? adapter.defaultModel,
  state,
  questions,
  apiKey,
  http: fetch,
  sleep: (ms) => Bun.sleep(ms),
  signal: AbortSignal.timeout(TIMEOUT_MS),
});
console.log(JSON.stringify(plain(reply.answers)));
