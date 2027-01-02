const { resolve } = require("node:path");
const { spawnSync } = require("node:child_process");

const CHECK = resolve(__dirname, "../check.ts");

module.exports = (output, context) => {
  const input = JSON.stringify({ caseId: context.vars.caseId, output: String(output) });
  const result = spawnSync("bun", [CHECK], { input, encoding: "utf-8" });
  if (result.status !== 0)
    return { pass: false, score: 0, reason: result.stderr.trim() || "check failed" };
  const { pass, reason } = JSON.parse(result.stdout);
  return { pass, score: pass ? 1 : 0, reason };
};
