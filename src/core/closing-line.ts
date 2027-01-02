/**
 * The line the instructions ask for at the end of every reply. Whatever needs it
 * reads it here, so the mark has one definition besides AGENTS.md.template.
 */

const CLOSING_LINE = /^[\s*_>]*\u{1F5E3}\uFE0F?\s*(?<text>.*?)[\s*_]*$/u;

/** What the reply's last line says after the mark, or null when that line is not the closing line. */
export function closingLineOf(reply: string): string | null {
  const lastLine = reply.trimEnd().split("\n").at(-1) ?? "";

  return CLOSING_LINE.exec(lastLine)?.groups?.text ?? null;
}
