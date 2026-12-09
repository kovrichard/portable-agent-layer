/**
 * Writes the answer-label system prompt and schema straight from src/, so the
 * eval always measures the prompt that ships.
 */
import { mkdir } from "node:fs/promises";
import {
  answerLabelJudgment,
  LABEL_SYSTEM,
  labelSchema,
} from "../../src/opinions/answer-label";

const { questions } = answerLabelJudgment({
  toolUseId: "",
  index: 0,
  question: "",
  options: [],
  recommended: null,
  words: "",
  source: "answer",
});
const generated = new URL("generated/", import.meta.url).pathname;
await mkdir(generated, { recursive: true });
await Bun.write(`${generated}system.txt`, LABEL_SYSTEM);
await Bun.write(`${generated}schema.json`, `${JSON.stringify(labelSchema(), null, 2)}\n`);
await Bun.write(`${generated}questions.json`, `${JSON.stringify(questions, null, 2)}\n`);
