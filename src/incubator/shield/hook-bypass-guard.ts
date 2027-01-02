/**
 * The shield's hook-bypass guard: plain code, no model. Given a shell command,
 * it says whether the command skips or switches off git hooks, and how.
 */

import {
  heredocProgram,
  isAssignment,
  programOf,
  programStart,
  segmentsOf,
  unquoted,
  withoutHeredocBodies,
  wordsOf,
} from "./shell-words";

type BypassRule = "no-verify" | "hooks-path" | "skip-env";

export interface BypassVerdict {
  action: "deny";
  rule: BypassRule;
}

const SHELLS = /^(?:ba|z|da|k)?sh$/;
const SCRIPT_FLAG = /^-[a-z]*c[a-z]*$/;
const HOOKS_PATH = /^core\.hookspath(?:=|$)/i;
/** husky 9 skips on HUSKY=0, husky 4 on any HUSKY_SKIP_HOOKS, pre-commit on any SKIP. */
const SKIPS_HOOKS = new Map([
  ["HUSKY", /^0$/],
  ["HUSKY_SKIP_HOOKS", /./],
  ["SKIP", /./],
]);
const GIT_VALUE_OPTIONS = new Set([
  "-C",
  "-c",
  "--config-env",
  "--git-dir",
  "--namespace",
]);
const CONFIG_OPTIONS = new Set(["-c", "--config-env"]);
/** `-n` in a commit flag cluster, before any flag that takes the rest as its value. */
const COMMIT_NO_VERIFY = /^-[^-mFcCtSu]*n/;
const TAKES_NEXT_WORD = /^-[^-mFcCtSu]*[mFcCt]$/;
const UNSETS = /^(?:--unset(?:-all)?|unset)$/;
const REDIRECT = /^\d*(?:>>?|<)/;
const REDIRECT_TARGET_FOLLOWS = /^\d*(?:>>?|<)$/;

const verdict = (rule: BypassRule): BypassVerdict => ({ action: "deny", rule });

function skipsByEnv(assignment: string): boolean {
  const [name, ...value] = assignment.split("=");

  return SKIPS_HOOKS.get(name)?.test(unquoted(value.join("="))) ?? false;
}

interface GitCall {
  configs: string[];
  subcommand: string;
  args: string[];
}

/** git's own options before the subcommand, with the `-c` settings they carry. */
function gitCallOf(args: string[]): GitCall {
  const configs: string[] = [];
  let i = 0;

  for (; i < args.length && args[i].startsWith("-"); i++) {
    const [option, attached] = args[i].split(/=(.*)/s);
    const value = attached ?? (GIT_VALUE_OPTIONS.has(option) ? args[++i] : undefined);
    if (CONFIG_OPTIONS.has(option) && value !== undefined) configs.push(value);
  }

  return { configs, subcommand: args[i] ?? "", args: args.slice(i + 1) };
}

/** The flags as given, past the values of `-m` and its kin and before `--`. */
function flagsOf(args: string[]): string[] {
  const end = args.indexOf("--");
  const flags = end < 0 ? args : args.slice(0, end);

  return flags.filter((_, i) => !TAKES_NEXT_WORD.test(flags[i - 1] ?? ""));
}

function skipsVerify({ subcommand, args }: GitCall): boolean {
  const flags = flagsOf(args);

  return (
    flags.includes("--no-verify") ||
    (subcommand === "commit" && flags.some((f) => COMMIT_NO_VERIFY.test(f)))
  );
}

function setsHooksPath({ subcommand, args }: GitCall): boolean {
  const key = args.findIndex((a) => HOOKS_PATH.test(a));
  if (subcommand !== "config" || key < 0) return false;

  return key < args.length - 1 || args.slice(0, key).some((a) => UNSETS.test(a));
}

function gitVerdict(args: string[]): BypassVerdict | null {
  const git = gitCallOf(args);
  if (skipsVerify(git)) return verdict("no-verify");

  return git.configs.some((c) => HOOKS_PATH.test(c)) || setsHooksPath(git)
    ? verdict("hooks-path")
    : null;
}

const withoutRedirects = (words: string[]) =>
  words.filter(
    (word, i) => !REDIRECT.test(word) && !REDIRECT_TARGET_FOLLOWS.test(words[i - 1] ?? "")
  );

function segmentVerdict(segment: string): BypassVerdict | null {
  const words = withoutRedirects(wordsOf(segment));
  const start = programStart(words);
  const program = programOf(words.slice(start));
  const args = words.slice(start + 1).map(unquoted);
  const scriptAt = args.findIndex((a) => SCRIPT_FLAG.test(a)) + 1;

  if (SHELLS.test(program) && scriptAt > 0) return guardHookBypass(args[scriptAt] ?? "");

  if (program === "export" && args.some(skipsByEnv)) return verdict("skip-env");

  if (program !== "git") return null;

  return words.slice(0, start).filter(isAssignment).some(skipsByEnv)
    ? verdict("skip-env")
    : gitVerdict(args);
}

/** Null when the command leaves git hooks alone. */
export function guardHookBypass(command: string): BypassVerdict | null {
  const scripts: string[] = [];
  const rest = withoutHeredocBodies(command, (opener, body) => {
    if (SHELLS.test(heredocProgram(opener))) scripts.push(body);
  });
  const verdicts = [
    ...segmentsOf(rest).map(segmentVerdict),
    ...scripts.map(guardHookBypass),
  ];

  return verdicts.find(Boolean) ?? null;
}
