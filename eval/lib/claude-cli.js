/**
 * A promptfoo provider that spawns the `claude` CLI exactly the way PAL does.
 *
 * PAL's inference layer routes through claude-spawn when the binary is on PATH
 * (previewInferenceRoute reports "claude-spawn"), never through an API key. An
 * anthropic: provider would therefore be evaluating a route that does not ship.
 * This mirrors buildClaudeArgs, so the eval exercises the real one.
 *
 * Usage in a config:
 *   providers:
 *     - id: file://../lib/claude-cli.js
 *       label: sonnet-5
 *       config: { model: claude-sonnet-5 }
 */

const { execFile } = require("node:child_process");

const DEFAULT_MODEL = "claude-haiku-4-5-20251001";
const TIMEOUT_MS = 120000;

class ClaudeCliProvider {
  constructor(options = {}) {
    this.model = options.config?.model ?? DEFAULT_MODEL;
    this.label = options.label ?? this.model;
  }

  id() {
    return `claude-cli:${this.model}`;
  }

  /** Never blocks, so promptfoo's -j really runs that many calls at once. */
  callApi(prompt) {
    return new Promise((resolve) => {
      const child = execFile(
        "claude",
        [
          "--print",
          "--no-session-persistence",
          "--model",
          this.model,
          "--tools",
          "",
          "--output-format",
          "text",
          "--setting-sources",
          "",
        ],
        { timeout: TIMEOUT_MS, env: { ...process.env, CLAUDECODE: undefined } },
        (error, stdout, stderr) =>
          resolve(error ? { error: stderr || String(error) } : { output: stdout.trim() })
      );
      // claude may exit without reading its input; the callback reports why
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);
    });
  }
}

module.exports = ClaudeCliProvider;
