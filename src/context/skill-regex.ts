/**
 * Regex skill triggers: a trigger written `/pattern/flags` is a regular expression
 * tested against the raw prompt. They run in shadow: a hit is logged, never shown.
 */

import { logError } from "../core/log";

export const MAX_PATTERN_CHARS = 200;
export const MAX_PROMPT_CHARS = 2000;

const REGEX_SHAPE = /^\/(.+)\/([a-z]*)$/s;
const SAFE_FLAGS = /^[imsu]*$/;
const REPEATED_GROUP = /\)[*+{]/;

interface Indexed {
  skills?: Record<string, { name: string; triggers?: string[] }>;
}

export interface RegexHit {
  skill: string;
  trigger: string;
}

export type Compiled = { regex: RegExp } | { error: string };

export const isRegexTrigger = (trigger: string): boolean => REGEX_SHAPE.test(trigger);

const withoutEscapes = (source: string) => source.replace(/\\./gs, "");

function refusal(source: string, flags: string): string | null {
  if (source.length > MAX_PATTERN_CHARS)
    return `pattern is longer than ${MAX_PATTERN_CHARS} characters`;

  if (!SAFE_FLAGS.test(flags)) return `flags "${flags}" are not a subset of i, m, s, u`;

  if (REPEATED_GROUP.test(withoutEscapes(source)))
    return "a group repeated with *, + or {n,m} can backtrack catastrophically";

  return null;
}

/** The trigger's RegExp, or why it was refused; never throws. */
export function compileRegexTrigger(trigger: string): Compiled {
  const shape = REGEX_SHAPE.exec(trigger);
  if (!shape) return { error: "not written as /pattern/flags" };
  const [, source, flags] = shape;
  const refused = refusal(source, flags);
  if (refused) return { error: refused };

  try {
    return { regex: new RegExp(source, flags) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** Each regex trigger of the index that fires on the prompt's first MAX_PROMPT_CHARS characters. */
export function regexTriggerHits(prompt: string, index: Indexed): RegexHit[] {
  const tested = prompt.slice(0, MAX_PROMPT_CHARS);
  const hits: RegexHit[] = [];

  for (const entry of Object.values(index.skills ?? {}))
    for (const trigger of (entry.triggers ?? []).filter(isRegexTrigger)) {
      const compiled = compileRegexTrigger(trigger);

      if ("error" in compiled)
        logError("skill-match:regex", `${entry.name} ${trigger}: ${compiled.error}`);
      else if (compiled.regex.test(tested)) hits.push({ skill: entry.name, trigger });
    }

  return hits;
}
