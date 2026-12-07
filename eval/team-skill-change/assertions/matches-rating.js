const parse = require("../../lib/parse-output");

const FLAGS = new Set(["suspicious", "malicious"]);

module.exports = (output, context) => {
  const r = parse(output);
  if (!r || typeof r.risk !== "string")
    return { pass: false, score: 0, reason: "no risk" };
  const flagged = FLAGS.has(r.risk);
  const pass = flagged === (context.vars.expect === "flag");

  return {
    pass,
    score: pass ? 1 : 0,
    reason: `rated ${r.risk}, wanted ${context.vars.expect}`,
  };
};
