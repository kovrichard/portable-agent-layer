import { describe, expect, test } from "bun:test";
import { spawnFailureReason } from "../src/inference/failure-reason";

// What claude -p --model claude-bogus-9 --output-format json printed on 2026-12-19, trimmed.
const UNKNOWN_MODEL_STDERR = [
  "Warning: Advisor disabled — base model 'claude-bogus-9' has no advisor rank in the model catalog.",
  '[claude-code:unrecognized_model] {"model":"claude-bogus-9","query_source":"sdk"}',
].join("\n");
const UNKNOWN_MODEL_STDOUT = JSON.stringify({
  type: "result",
  is_error: true,
  api_error_status: 404,
  api_error_type: "not_found_error",
  result:
    "There's an issue with the selected model (claude-bogus-9). It may not exist or you may not have access to it. Run --model to pick a different model.",
});
const ARGS = ["-p", "--model", "claude-bogus-9", "--output-format", "json"];

describe("spawnFailureReason", () => {
  test("an unknown model id is named as one, not as stderr's first warning", () => {
    const reason = spawnFailureReason(
      UNKNOWN_MODEL_STDOUT,
      UNKNOWN_MODEL_STDERR,
      ARGS,
      1
    );

    expect(reason).toStartWith('unknown model id "claude-bogus-9"');
    expect(reason).toContain("There's an issue with the selected model");
    expect(reason).not.toContain("Advisor disabled");
  });

  test("the unrecognized_model marker alone is enough", () => {
    expect(spawnFailureReason("", UNKNOWN_MODEL_STDERR, ARGS, 1)).toStartWith(
      'unknown model id "claude-bogus-9"'
    );
  });

  test("the agent's own result outranks stderr", () => {
    const stdout = JSON.stringify({ result: "quota hit\nmore" });

    expect(spawnFailureReason(stdout, "Warning: noise", ["-p"], 1)).toBe("quota hit");
  });

  test("without a result, stderr's first line, then stdout's, then the exit code", () => {
    expect(spawnFailureReason("", "\n bad thing \n", ["-p"], 2)).toBe("bad thing");
    expect(spawnFailureReason("plain words", "", ["-p"], 2)).toBe("plain words");
    expect(spawnFailureReason("", "", ["-p"], 3)).toBe("exited 3");
  });
});
