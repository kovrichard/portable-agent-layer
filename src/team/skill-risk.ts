/**
 * Deterministic checks on what a new team skill version adds: new hosts and
 * IP addresses, downloads piped into a shell, decoded text run as code, reads
 * of credential files, recursive deletes of home or root, and credentials.
 */

import { secretsIn } from "./secret-scan";
import type { SkillFiles } from "./team-skills";

export interface RiskFinding {
  kind: string;
  detail: string;
}

const PATTERNS: [string, RegExp][] = [
  [
    "pipes a download into a shell",
    /\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z|da)?sh\b|\|\s*(iex|Invoke-Expression)\b/i,
  ],
  [
    "runs decoded text",
    /base64\s+(-d|--decode)[^\n]*\|\s*(ba)?sh\b|\beval\s*\(\s*(atob|Buffer\.from)\b/i,
  ],
  [
    "reads credential files",
    /~\/\.ssh\b|\.aws\/credentials|\bid_(rsa|ed25519)\b|\.netrc\b|\.git-credentials\b/,
  ],
  [
    "deletes home or root recursively",
    /\brm\s+-[a-z]*r[a-z]*\s+(\/|~|\$HOME)(\s|$|\/\s)/i,
  ],
];

const URLS = /https?:\/\/[^\s"'`<>)\]]+/g;
const IPS = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

function hostsIn(text: string): Set<string> {
  const hosts = Array.from(text.matchAll(URLS), (m) => {
    try {
      return new URL(m[0]).hostname;
    } catch {
      return "";
    }
  });

  return new Set(hosts.filter(Boolean));
}

const ipsIn = (text: string) =>
  new Set(
    Array.from(text.matchAll(IPS), (m) => m[0]).filter((ip) => !ip.startsWith("127."))
  );

/** The lines each file gains, as `path: line`, judged against the same file before. */
function addedLines(before: SkillFiles | null, after: SkillFiles): string[] {
  return Object.entries(after).flatMap(([path, text]) => {
    const old = new Set((before?.[path] ?? "").split("\n"));

    return text
      .split("\n")
      .filter((line) => line.trim() && !old.has(line))
      .map((line) => `${path}: ${line}`);
  });
}

/** Every line removed or added, file by file, for a member to read before approving. */
export function changeSummary(before: SkillFiles | null, after: SkillFiles): string {
  const paths = [
    ...new Set([...Object.keys(before ?? {}), ...Object.keys(after)]),
  ].sort();

  return paths
    .flatMap((path) => {
      const old = (before?.[path] ?? "").split("\n").filter((l) => l.trim());
      const now = (after[path] ?? "").split("\n").filter((l) => l.trim());
      const gone = old.filter((l) => !now.includes(l)).map((l) => `- ${l}`);
      const added = now.filter((l) => !old.includes(l)).map((l) => `+ ${l}`);

      return gone.length + added.length ? [`--- ${path}`, ...gone, ...added] : [];
    })
    .join("\n");
}

function newOnes(found: Set<string>, known: Set<string>, kind: string): RiskFinding[] {
  return [...found].filter((x) => !known.has(x)).map((detail) => ({ kind, detail }));
}

export function riskFindings(
  before: SkillFiles | null,
  after: SkillFiles
): RiskFinding[] {
  const added = addedLines(before, after).join("\n");
  const old = Object.values(before ?? {}).join("\n");
  const patterns = PATTERNS.flatMap(([kind, re]) => {
    const hit = added.match(re);

    return hit ? [{ kind, detail: hit[0].trim() }] : [];
  });

  return [
    ...newOnes(hostsIn(added), hostsIn(old), "new host"),
    ...newOnes(ipsIn(added), ipsIn(old), "new IP address"),
    ...patterns,
    ...secretsIn(added).map((detail) => ({ kind: "holds a credential", detail })),
  ];
}
