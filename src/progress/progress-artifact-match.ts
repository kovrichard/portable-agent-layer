type ArtifactRef = { kind: string; ref: string };

const PR_URL_RE = /^https?:\/\//;
const SHORT_SHA_LENGTH = 7;

const BETWEEN_NUMBERS = /^(?:prs?|pull|requests?|and|&|\+)$/i;

function markedPr(word: string): string | null {
  const [, repo, number] = /^([\w.-]+\/[\w.-]+)#(\d+)\b/.exec(word) ?? [];
  if (repo) return `https://github.com/${repo}/pull/${number}`;

  return /^(?:https?:\/\/\S+?\/pull\/|#)\d+\b/.exec(word)?.[0] ?? null;
}

/**
 * Every PR a reference names, as `gh` can look it up. A number without a mark
 * counts only before the first other word: `166 Phase 3` names one.
 */
export function prsInRef(ref: string): string[] {
  const words = ref.split(/[\s,;()]+|:(?=\s|$)/).filter(Boolean);
  const isBare = (word: string) => /^\d+$/.test(word);
  const firstOther = words.findIndex(
    (word) => !isBare(word) && !BETWEEN_NUMBERS.test(word) && !markedPr(word)
  );
  const end = firstOther === -1 ? words.length : firstOther;

  return words.flatMap(
    (word, at) => markedPr(word) ?? (isBare(word) && at < end ? word : [])
  );
}

function prNumberOf(ref: string): string | null {
  return /(\d+)$/.exec(ref)?.[1] ?? null;
}

export function samePr(a: string, b: string): boolean {
  if (PR_URL_RE.test(a) && PR_URL_RE.test(b)) return a === b;
  const number = prNumberOf(a);

  return number !== null && number === prNumberOf(b);
}

function sameCommit(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];

  return short.length >= SHORT_SHA_LENGTH && long.startsWith(short);
}

export function sameArtifact(a: ArtifactRef, b: ArtifactRef): boolean {
  if (a.kind !== b.kind) return false;

  if (a.kind === "pr") return samePr(a.ref, b.ref);

  if (a.kind === "commit") return sameCommit(a.ref, b.ref);

  return a.ref === b.ref;
}
