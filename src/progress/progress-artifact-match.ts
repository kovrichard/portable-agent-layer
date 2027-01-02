type ArtifactRef = { kind: string; ref: string };

const PR_URL_RE = /^https?:\/\//;
const SHORT_SHA_LENGTH = 7;

/** What `gh` can look up in a PR reference, without the words around it. Null when it names no PR. */
export function prInRef(ref: string): string | null {
  const named = ref.trim();
  const [, repo, number] = /^([\w.-]+\/[\w.-]+)#(\d+)\b/.exec(named) ?? [];
  if (repo) return `https://github.com/${repo}/pull/${number}`;

  return /^(?:https?:\/\/\S+?\/pull\/\d+|#?\d+)\b/.exec(named)?.[0] ?? null;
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
