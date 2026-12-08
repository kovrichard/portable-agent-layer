/**
 * The deterministic check every team publish passes first (principle 2): a hit
 * blocks the publish. Patterns are the formats of real credentials, so a hit is
 * almost never prose.
 */

// 2026-12-07: formats from the providers' own docs; generic "password=" is left out, it hits prose too often
const PATTERNS: [string, RegExp][] = [
  ["private key", /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ["AWS access key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ["Anthropic key", /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ["OpenAI key", /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Stripe key", /\b(?:sk|rk)_live_[0-9A-Za-z]{24,}\b/],
  ["npm token", /\bnpm_[A-Za-z0-9]{36}\b/],
];

/** The kinds of credential found in `text`, empty when it is clean. */
export function secretsIn(text: string): string[] {
  return PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
}
