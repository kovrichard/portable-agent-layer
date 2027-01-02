/**
 * The shell parsing every shield guard shares: a command line split into
 * segments, words and the program each segment runs. Plain text work, no shell.
 */

const WRAPPERS = new Set([
  "sudo",
  "env",
  "nice",
  "time",
  "timeout",
  "command",
  "nohup",
  "rtk",
]);
const KEYWORDS = new Set([
  "if",
  "then",
  "elif",
  "else",
  "while",
  "until",
  "do",
  "!",
  "{",
]);
const WRAPPER_ARGUMENT = /^(?:-.*|\d+(?:\.\d+)?[smhd]?)$/;
const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const HEREDOC_OPENER = /(?<!<)<<(?!<)-?\s*(['"]?)(\w+)\1/g;
const QUOTED = String.raw`'[^']*'|"[^"\\]*(?:\\[\s\S][^"\\]*)*"`;
const QUOTED_STRETCH = new RegExp(QUOTED, "g");
/** A comment, a separator, or a stretch of text that holds neither. */
const PIECE = new RegExp(
  String.raw`(?<=^|[\s;&|()])(#[^\n]*)|([;&|\n()])|\\(?:\r\n|[\s\S])|${QUOTED}|[^\\'"#;&|\n()]+|[\s\S]`,
  "g"
);
const LINE_CONTINUATION = /^\\\r?\n$/;
const WORD = new RegExp(String.raw`(?:\\[\s\S]|${QUOTED}|[^\s\\'"]|['"\\])+`, "g");

/** Split on ; && || | & newlines and parentheses outside quotes, comments left out. */
export function segmentsOf(command: string): string[] {
  const segments: string[] = [];
  let current = "";

  for (const [piece, comment, separator] of command.matchAll(PIECE)) {
    if (separator) {
      segments.push(current);
      current = "";
    } else if (!comment) current += LINE_CONTINUATION.test(piece) ? " " : piece;
  }

  return [...segments, current].map((s) => s.trim()).filter(Boolean);
}

export function wordsOf(segment: string): string[] {
  return segment.match(WORD) ?? [];
}

/** The word as the program gets it: `"my dir"/.env` is one path. Quotes inside quotes stay. */
export const unquoted = (word: string) =>
  word.replace(QUOTED_STRETCH, (stretch) => stretch.slice(1, -1));

export const isAssignment = (word: string) => ASSIGNMENT.test(word);

/** Where the program starts, past shell keywords, assignments, wrappers and their options. */
export function programStart(words: string[]): number {
  let wrapped = false;
  const start = words.findIndex((word) => {
    if (wrapped && WRAPPER_ARGUMENT.test(word)) return false;

    wrapped = WRAPPERS.has(word) || (wrapped && isAssignment(word));

    return !wrapped && !isAssignment(word) && !KEYWORDS.has(word);
  });

  return start < 0 ? words.length : start;
}

/** The program and its arguments as written, past assignments and wrappers. */
export const commandOf = (words: string[]) => words.slice(programStart(words));

export function programOf(command: string[]): string {
  const name = unquoted(command[0] ?? "")
    .split(/[/\\]/)
    .at(-1);

  return (name ?? "").replace(/\.exe$/i, "");
}

interface Heredoc {
  opener: string;
  rest: string;
  tag: string;
}

/** The last heredoc a line opens whose closing tag stands further down. */
function heredocOf(line: string, closes: (tag: string) => boolean): Heredoc | null {
  const opened = Array.from(line.matchAll(HEREDOC_OPENER)).findLast((m) => closes(m[2]));
  if (!opened) return null;

  return {
    opener: line.slice(0, opened.index),
    rest: line.slice(opened.index + opened[0].length),
    tag: opened[2],
  };
}

/** The command with each heredoc body cut out; `visit` sees the line that opens it and the body. */
export function withoutHeredocBodies(
  command: string,
  visit: (opener: string, body: string) => void
): string {
  const lines = command.split("\n");
  const lastLineOf = new Map(lines.map((line, i) => [line.trim(), i]));
  const kept: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const from = i + 1;
    const doc = heredocOf(lines[i], (tag) => (lastLineOf.get(tag) ?? -1) >= from);
    kept.push(doc ? `${doc.opener}${doc.rest}` : lines[i]);

    if (!doc) continue;

    i = from;

    while (lines[i].trim() !== doc.tag) i++;

    visit(doc.opener, lines.slice(from, i).join("\n"));
  }

  return kept.join("\n");
}

/** The program a heredoc's opening line feeds the body to. */
export const heredocProgram = (opener: string) =>
  programOf(commandOf(wordsOf(segmentsOf(opener).at(-1) ?? "")));
