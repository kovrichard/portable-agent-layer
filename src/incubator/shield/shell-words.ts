/**
 * The shell parsing every shield guard shares: a command line split into
 * segments, words and the program each segment runs. Plain text work, no shell.
 */

const WRAPPERS = new Set(["sudo", "env", "nice", "time", "command", "nohup", "rtk"]);
const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const HEREDOC = /([^\n]*)<<-?\s*(['"]?)(\w+)\2([^\n]*)\n([\s\S]*?)\n[ \t]*\3(?=\n|$)/g;

/** Split on ; && || | & newlines and parentheses that sit outside quotes. */
export function segmentsOf(command: string): string[] {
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

export function wordsOf(segment: string): string[] {
  return segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
}

export const unquoted = (word: string) => word.replace(/^(["'])([\s\S]*)\1$/, "$2");

export const isAssignment = (word: string) => ASSIGNMENT.test(word);

/** Where the program starts, past leading assignments and wrappers. */
export function programStart(words: string[]): number {
  let start = 0;

  while (
    start < words.length &&
    (isAssignment(words[start]) || WRAPPERS.has(words[start]))
  )
    start++;

  return start;
}

/** The program and its arguments as written, past assignments and wrappers. */
export const commandOf = (words: string[]) => words.slice(programStart(words));

export function programOf(command: string[]): string {
  return (
    unquoted(command[0] ?? "")
      .split(/[/\\]/)
      .at(-1) ?? ""
  );
}

/** The command with each heredoc body cut out; `visit` sees the line that opens it and the body. */
export function withoutHeredocBodies(
  command: string,
  visit: (opener: string, body: string) => void
): string {
  return command.replace(
    HEREDOC,
    (_whole, opener: string, _q, _tag, rest: string, body: string) => {
      visit(opener, body);

      return `${opener}${rest}`;
    }
  );
}

/** The program a heredoc's opening line feeds the body to. */
export const heredocProgram = (opener: string) =>
  programOf(commandOf(wordsOf(segmentsOf(opener).at(-1) ?? "")));
