/**
 * Personal names in text meant for a shared repository: the people PAL knows,
 * matched as whole words or identifier parts, accents and case set aside. The
 * names come from this machine at run time and are never written anywhere.
 */

const SHORTEST_PART = 4;

export interface PrivacyHit {
  line: number;
  term: string;
}

const fold = (text: string) =>
  text.normalize("NFKD").replaceAll(/\p{M}/gu, "").toLowerCase();

const isEmail = (name: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name.trim());

/** Each name's parts of four letters or more, folded; an email stays whole. */
export function nameTerms(names: readonly string[]): Set<string> {
  return new Set(
    names.flatMap((name) =>
      isEmail(name)
        ? [fold(name.trim())]
        : fold(name)
            .split(/[^\p{L}\p{N}]+/u)
            .filter((part) => part.length >= SHORTEST_PART)
    )
  );
}

/** The words of a line, with identifiers split at camelCase and underscores. */
const wordsOf = (line: string) =>
  fold(line.replaceAll(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2"))
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

function withoutAllowed(line: string, allowed: readonly string[]): string {
  return allowed.reduce(
    (rest, context) => rest.replaceAll(new RegExp(escaped(context), "gi"), " "),
    line
  );
}

const escaped = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every name term in the text, once per line, outside the allowed contexts. */
export function privacyHits(
  text: string,
  terms: ReadonlySet<string>,
  allowed: readonly string[]
): PrivacyHit[] {
  const emails = [...terms].filter(isEmail);

  return text.split("\n").flatMap((raw, i) => {
    const line = withoutAllowed(raw, allowed);
    const words = new Set(wordsOf(line).filter((word) => terms.has(word)));
    const folded = fold(line);
    const mails = emails.filter((email) => folded.includes(email));

    return [...words, ...mails].map((term) => ({ line: i + 1, term }));
  });
}
