/**
 * A promptfoo provider that asks System One (Jev unless the settings pin another
 * model) the same typed questions judge() sends, with the case's vars as the
 * state, and returns the answers as the JSON the small tier's fallback prints,
 * so one assertion scores both.
 *
 * Usage in a config:
 *   providers:
 *     - id: file://../lib/pal-jev.js
 *       label: jev
 *       config:
 *         questions: eval/<name>/generated/questions.json   # repo-relative
 *         state: [question, options, words]                 # the vars sent as state
 */

const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { spawnSync } = require("node:child_process");

const REPO = resolve(__dirname, "../..");
const ASK = resolve(__dirname, "jev-ask.ts");

class PalJevProvider {
  constructor(options = {}) {
    this.config = options.config ?? {};
    this.label = options.label ?? "jev";
    this.questions = JSON.parse(
      readFileSync(resolve(REPO, this.config.questions), "utf-8")
    );
  }

  id() {
    return "pal-jev";
  }

  callApi(_prompt, context) {
    const vars = context?.vars ?? {};
    const state = Object.fromEntries(
      (this.config.state ?? []).map((k) => [k, String(vars[k] ?? "")])
    );
    const started = Date.now();
    const result = spawnSync("bun", [ASK], {
      input: JSON.stringify({ state, questions: this.questions }),
      encoding: "utf-8",
      cwd: REPO,
    });
    if (result.status !== 0)
      return { error: (result.stderr ?? "").trim() || `jev-ask exited ${result.status}` };

    return { output: result.stdout.trim(), latencyMs: Date.now() - started };
  }
}

module.exports = PalJevProvider;
