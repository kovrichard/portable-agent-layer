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
/** husky 9 and lefthook skip on 0, husky 4 on any HUSKY_SKIP_HOOKS, pre-commit on any SKIP. */
const SKIPS_HOOKS = new Map([
  ["HUSKY", /^0$/],
  ["HUSKY_SKIP_HOOKS", /./],
  ["LEFTHOOK", /^(?:0|false)$/],
  ["SKIP", /./],
]);
const RUNS_HOOKS = new Set([
  "am",
  "cherry-pick",
  "commit",
  "merge",
  "pull",
  "push",
  "rebase",
  "revert",
]);
const GIT_VALUE_OPTIONS = new Set([
  "-C",
  "-c",
  "--config-env",
  "--git-dir",
  "--namespace",
]);
const CONFIG_OPTIONS = new Set(["-c", "--config-env"]);
/** git takes any unambiguous start of a long option. */
const NO_VERIFY = /^--no-veri(?:fy?)?$/;
/** `-n` in a flag cluster, before any flag that takes the rest as its value. */
const SHORT_NO_VERIFY = new Map([
  ["commit", /^-[^-mFcCtSu]*n/],
  ["am", /^-[^-CpS]*n/],
]);
const TAKES_NEXT_WORD = /^(?:-[^-mFcCtSu]*[mFcCt]|--message|--file)$/;
const UNSETS = /^(?:--unset(?:-all)?|unset)$/;
const REDIRECT = /^\d*(?:>>?|<)/;
const REDIRECT_TARGET_FOLLOWS = /^\d*(?:>>?|<)$/;
const CONFIG_KEY_VARIABLE = /^GIT_CONFIG_KEY_\d+=(.*)$/;
const POWERSHELL_VARIABLE = /^\$env:(\w+)\s*=\s*(\S+)$/i;
const POWERSHELL_TEXT = /@(['"])\r?\n[\s\S]*?\n\1@/g;

const verdict = (rule: BypassRule): BypassVerdict => ({ action: "deny", rule });

function skipsByEnv(assignment: string): boolean {
  const [name, ...value] = assignment.split("=");

  return SKIPS_HOOKS.get(name)?.test(unquoted(value.join("="))) ?? false;
}

const namesHooksPath = (assignment: string) =>
  HOOKS_PATH.test(unquoted(CONFIG_KEY_VARIABLE.exec(assignment)?.[1] ?? ""));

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
  const short = SHORT_NO_VERIFY.get(subcommand);

  return flagsOf(args).some((flag) => NO_VERIFY.test(flag) || short?.test(flag));
}

function setsHooksPath({ subcommand, args }: GitCall): boolean {
  const key = args.findIndex((a) => HOOKS_PATH.test(a));
  if (subcommand !== "config" || key < 0) return false;

  return key < args.length - 1 || args.slice(0, key).some((a) => UNSETS.test(a));
}

function gitVerdict(git: GitCall, environment: string[]): BypassVerdict | null {
  if (setsHooksPath(git)) return verdict("hooks-path");

  if (!RUNS_HOOKS.has(git.subcommand)) return null;

  if (environment.some(skipsByEnv)) return verdict("skip-env");

  if (skipsVerify(git)) return verdict("no-verify");

  return git.configs.some((c) => HOOKS_PATH.test(c)) || environment.some(namesHooksPath)
    ? verdict("hooks-path")
    : null;
}

const withoutRedirects = (words: string[]) =>
  words.filter(
    (word, i) => !REDIRECT.test(word) && !REDIRECT_TARGET_FOLLOWS.test(words[i - 1] ?? "")
  );

interface Step {
  program: string;
  args: string[];
  environment: string[];
}

function stepOf(segment: string): Step {
  const words = withoutRedirects(wordsOf(segment));
  const start = programStart(words);

  return {
    program: programOf(words.slice(start)),
    args: words.slice(start + 1).map(unquoted),
    environment: words.slice(0, start).filter(isAssignment),
  };
}

/** What a step sets for every later one: `export X=…`, or `$env:X = …` in PowerShell. */
function exportedBy(segment: string): string[] {
  const powershell = POWERSHELL_VARIABLE.exec(segment);
  if (powershell) return [`${powershell[1].toUpperCase()}=${powershell[2]}`];

  const { program, args } = stepOf(segment);

  return program === "export" ? args : [];
}

function stepVerdict(segment: string, exported: string[]): BypassVerdict | null {
  const { program, args, environment } = stepOf(segment);
  const scriptAt = args.findIndex((a) => SCRIPT_FLAG.test(a)) + 1;

  if (SHELLS.test(program) && scriptAt > 0) return guardHookBypass(args[scriptAt] ?? "");

  return program === "git"
    ? gitVerdict(gitCallOf(args), [...exported, ...environment])
    : null;
}

function stepVerdicts(command: string): (BypassVerdict | null)[] {
  const exported: string[] = [];

  return segmentsOf(command).map((segment) => {
    exported.push(...exportedBy(segment));

    return stepVerdict(segment, exported);
  });
}

/** Null when the command leaves git hooks alone. */
export function guardHookBypass(command: string): BypassVerdict | null {
  const scripts: string[] = [];
  const withoutTexts = command.replace(POWERSHELL_TEXT, "''");
  const rest = withoutHeredocBodies(withoutTexts, (opener, body) => {
    if (SHELLS.test(heredocProgram(opener))) scripts.push(body);
  });
  const verdicts = [...stepVerdicts(rest), ...scripts.map(guardHookBypass)];

  return verdicts.find(Boolean) ?? null;
}
