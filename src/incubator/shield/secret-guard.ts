/**
 * The shield's first layer: an agent may use a credential file but never read
 * it. Plain code, no model. Given one tool call, it says whether the call
 * touches a credential file, and whether that touch is a use or a read.
 */

import { homedir } from "node:os";
import { isCredentialSettings, isSecretPath } from "./secret-paths";

type GuardAction = "allow" | "deny";

type GuardRule =
  | "file-read"
  | "no-content"
  | "sourced"
  | "use-flag"
  | "use-program"
  | "existence-check"
  | "metadata"
  | "captured"
  | "inline-code"
  | "shell-read";

export interface GuardCall {
  tool: string;
  filePath?: string;
  command?: string;
}

export interface GuardVerdict {
  action: GuardAction;
  rule: GuardRule;
  /** The credential file the call touched. */
  secret: string;
}

const READING_TOOLS = new Set([
  "read",
  "grep",
  "edit",
  "multiedit",
  "notebookedit",
  "view",
  "read_file",
  "str_replace_editor",
]);

const HOME_PREFIX = /^(?:~|\$HOME|\$\{HOME\})(?=[/\\]|$)/;
const WRAPPERS = new Set(["sudo", "env", "nice", "time", "command", "nohup", "rtk"]);
const SOURCING = new Set([".", "source"]);
const USE_PROGRAMS = new Set(["ssh-add", "ssh-keygen"]);
/** `-i` is an identity file only to these; to grep and sed it is something else. */
const IDENTITY_PROGRAMS = new Set(["ssh", "scp", "sftp", "ssh-copy-id"]);
const USE_FLAGS = new Set([
  "--env-file",
  "--identity-file",
  "--kubeconfig",
  "--key",
  "--cert",
  "--cacert",
  "--private-key",
  "--key-file",
  "--credentials-file",
]);
const GREPS = new Set(["grep", "egrep", "fgrep", "rg"]);
const EXISTENCE_FLAG =
  /^(?:-[a-zA-Z]*[cqlL][a-zA-Z]*|--count|--quiet|--silent|--files-with(?:out)?-matches?)$/;
const METADATA = new Set([
  "ls",
  "stat",
  "chmod",
  "chown",
  "test",
  "[",
  "wc",
  "file",
  "touch",
  "rm",
  "du",
  "realpath",
  "readlink",
]);
const GIT_METADATA = new Set(["check-ignore", "ls-files", "status", "rm"]);
const CODE_RUNNER =
  /^(?:(?:ba|z|da)?sh|python[\d.]*|node|bun|deno|perl|ruby|php|pwsh|powershell)$/;
const HEREDOC = /([^\n]*)<<-?\s*(['"]?)(\w+)\2([^\n]*)\n([\s\S]*?)\n[ \t]*\3(?=\n|$)/g;
/** `X=$(…)` keeps a value in a variable; `source <(…)` loads it into the shell. */
const CAPTURE_OPENER = /\b[A-Za-z_]\w*="?\$\(|(?:^|[\s;&|])(?:source|\.)\s+<\(/;
/** Flags whose value is a file the program writes, such as a key openssl generates. */
const OUTPUT_FLAGS = new Set(["-o", "-out", "-keyout", "--output"]);
const STRING_LITERAL = /(['"`])([^'"`\n\s]{1,200})\1/g;
const PATTERN_FIRST = new Set([...GREPS, "jq", "sed", "awk"]);
const PATTERN_FLAGS = new Set([
  "-e",
  "-f",
  "--regexp",
  "--file",
  "--expression",
  "--from-file",
]);
/** Regex and jq syntax that no file path carries. */
const LOOKS_LIKE_PATTERN = /[|^[\]]|\\\.|\.\*/;

const expandHome = (token: string) => token.replace(HOME_PREFIX, () => homedir());

function secretIn(token: string): string | null {
  const bare = token.replace(/^[@<]+/, "");
  const candidates = [bare, bare.replace(/[*?]/g, "")];

  const guarded = (path: string) => isSecretPath(path) && !isCredentialSettings(path);

  return candidates.some((c) => c && guarded(expandHome(c))) ? bare : null;
}

/** Split on ; && || | & newlines and parentheses that sit outside quotes. */
function segmentsOf(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: string | null = null;

  for (const ch of command) {
    if (quote) quote = ch === quote ? null : quote;
    else if (ch === "'" || ch === '"') quote = ch;
    else if (/[;&|\n()]/.test(ch)) {
      segments.push(current);
      current = "";
      continue;
    }

    current += ch;
  }

  return [...segments, current].map((s) => s.trim()).filter(Boolean);
}

function wordsOf(segment: string): string[] {
  return segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
}

const unquoted = (word: string) => word.replace(/^(["'])([\s\S]*)\1$/, "$2");
const isProse = (word: string) => /^["']/.test(word) && /\s/.test(word);

/** The program and its arguments as written, past assignments and wrappers. */
function commandOf(words: string[]): string[] {
  let start = 0;

  while (
    start < words.length &&
    (/^[A-Za-z_]\w*=/.test(words[start]) || WRAPPERS.has(words[start]))
  )
    start++;

  return words.slice(start);
}

interface Touch {
  secret: string;
  /** The word before it, so `-i key` reads as a use. */
  flag: string | undefined;
  /** The target of `>` or `>>`: written, not read. */
  written: boolean;
}

const isRedirect = (word: string | undefined) =>
  word !== undefined && /^\d*>>?$/.test(word);

/** In code, only a whole string literal names a file: `open('.env')`, not `"drop .env from git"`. */
function literalsIn(code: string): string[] {
  return Array.from(code.matchAll(STRING_LITERAL), (m) => m[2]);
}

/** The search pattern or script of grep, jq, sed and awk names no file. */
function patternIndex(program: string, args: string[]): number {
  if (!PATTERN_FIRST.has(program) || args.some((a) => PATTERN_FLAGS.has(a))) return -1;

  return args.findIndex((a) => !a.startsWith("-"));
}

function wordTouches(
  word: string,
  before: string | undefined,
  inlineCode: boolean
): Touch[] {
  const [flag, value] = word.startsWith("--") ? word.split("=", 2) : [];
  if (flag && value !== undefined) {
    const secret = secretIn(unquoted(value));

    return secret ? [{ secret, flag, written: false }] : [];
  }

  if (isProse(word) && !inlineCode) return [];
  const written =
    isRedirect(before) || /^\d*>/.test(word) || OUTPUT_FLAGS.has(before ?? "");
  const tokens =
    inlineCode && /^["']/.test(word)
      ? literalsIn(unquoted(word))
      : [unquoted(word).replace(/^\d*>>?/, "")];

  return tokens.flatMap((t) => {
    const secret = secretIn(t);

    return secret ? [{ secret, flag: before && unquoted(before), written }] : [];
  });
}

function touchesIn(program: string, args: string[], inlineCode: boolean): Touch[] {
  const pattern = patternIndex(program, args.map(unquoted));

  return args.flatMap((word, i) =>
    i === pattern || LOOKS_LIKE_PATTERN.test(word)
      ? []
      : wordTouches(word, args[i - 1], inlineCode)
  );
}

function programOf(command: string[]): string {
  return (
    unquoted(command[0] ?? "")
      .split(/[/\\]/)
      .at(-1) ?? ""
  );
}

function allowedRule(
  program: string,
  args: string[],
  touches: Touch[]
): GuardRule | null {
  if (touches.every((t) => t.written)) return "no-content";

  if (SOURCING.has(program)) return "sourced";
  const usesFlag = (flag: string | undefined) =>
    flag !== undefined &&
    (USE_FLAGS.has(flag) || (flag === "-i" && IDENTITY_PROGRAMS.has(program)));
  if (touches.every((t) => usesFlag(t.flag))) return "use-flag";

  if (USE_PROGRAMS.has(program)) return "use-program";

  if (GREPS.has(program) && args.some((a) => EXISTENCE_FLAG.test(a)))
    return "existence-check";

  if (METADATA.has(program)) return "metadata";

  if (program === "git" && GIT_METADATA.has(args[0] ?? "")) return "metadata";

  if (program === "find" && !args.some((a) => /^-(?:exec|execdir|ok)$/.test(a)))
    return "metadata";

  return null;
}

function segmentVerdict(segment: string): GuardVerdict | null {
  const command = commandOf(wordsOf(segment));
  const program = programOf(command);
  const inlineCode = CODE_RUNNER.test(program);
  const touches = touchesIn(program, command.slice(1), inlineCode);
  if (touches.length === 0) return null;
  const secret = touches[0].secret;
  const allowed = allowedRule(program, command.slice(1).map(unquoted), touches);
  if (allowed) return { action: "allow", rule: allowed, secret };

  return { action: "deny", rule: inlineCode ? "inline-code" : "shell-read", secret };
}

/** Heredoc bodies are prose, unless the line that opens one runs code. */
function withoutHeredocs(command: string, out: GuardVerdict[]): string {
  return command.replace(
    HEREDOC,
    (_whole, opener: string, _q, _tag, rest: string, body: string) => {
      const program = programOf(commandOf(wordsOf(segmentsOf(opener).at(-1) ?? "")));
      const secret = literalsIn(body).map(secretIn).find(Boolean);
      if (secret && CODE_RUNNER.test(program))
        out.push({ action: "deny", rule: "inline-code", secret });

      return `${opener}${rest}`;
    }
  );
}

/** Where the `$(…)` that opens at `start` closes, quotes and nesting kept apart. */
function closingParen(command: string, start: number): number {
  let depth = 1;
  let quote: string | null = null;

  for (let i = start; i < command.length; i++) {
    const ch = command[i];

    if (quote) quote = ch === quote ? null : quote;
    else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return i;
  }

  return command.length;
}

/** A value read into a variable is used, not shown. */
function withoutCaptures(command: string, out: GuardVerdict[]): string {
  const opener = CAPTURE_OPENER.exec(command);
  if (!opener) return command;
  const start = opener.index + opener[0].length;
  const end = closingParen(command, start);

  for (const segment of segmentsOf(command.slice(start, end))) {
    const verdict = segmentVerdict(segment);
    if (verdict) out.push({ ...verdict, action: "allow", rule: "captured" });
  }

  return withoutCaptures(command.slice(0, opener.index) + command.slice(end + 1), out);
}

function shellVerdict(command: string): GuardVerdict | null {
  const verdicts: GuardVerdict[] = [];
  const rest = withoutCaptures(withoutHeredocs(command, verdicts), verdicts);

  for (const segment of segmentsOf(rest)) {
    const verdict = segmentVerdict(segment);
    if (verdict) verdicts.push(verdict);
  }

  return verdicts.find((v) => v.action === "deny") ?? verdicts[0] ?? null;
}

/** Null when the call touches no credential file. */
export function guardSecrets(call: GuardCall): GuardVerdict | null {
  if (call.command !== undefined) return shellVerdict(call.command);
  const secret = call.filePath ? secretIn(call.filePath) : null;
  if (!secret) return null;
  const reads = READING_TOOLS.has(call.tool.toLowerCase());

  return {
    action: reads ? "deny" : "allow",
    rule: reads ? "file-read" : "no-content",
    secret,
  };
}
