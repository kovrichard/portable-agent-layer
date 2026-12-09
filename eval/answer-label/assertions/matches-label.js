const parse = require("../../lib/parse-output");

module.exports = (output, context) => {
  const r = parse(output);
  if (!r || typeof r.label !== "string")
    return { pass: false, score: 0, reason: "no label" };
  const pass = r.label === context.vars.expect;

  return {
    pass,
    score: pass ? 1 : 0,
    reason: `${r.label}, wanted ${context.vars.expect}`,
  };
};
