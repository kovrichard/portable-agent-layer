/**
 * The line an agent closes its reply with. PAL's instructions ask for it and
 * PAL reads it back, so the mark it starts with is written here alone; the
 * template takes it as `{{CLOSING_MARK}}`.
 */

export const CLOSING_MARK = "🗣️";

const VARIATION_SELECTOR = "\uFE0F";
const MARKED = new RegExp(
  String.raw`^[\s>*]*${CLOSING_MARK.replace(VARIATION_SELECTOR, "")}${VARIATION_SELECTOR}?(?<said>.*)$`,
  "u"
);

export const isClosingLine = (line: string) => MARKED.test(line);

const withoutEmphasis = (text: string) => text.replaceAll("**", "").trim();

function withoutName(said: string, assistant: string): string {
  const end = said.indexOf(":");
  const name = withoutEmphasis(said.slice(0, Math.max(end, 0))).toLowerCase();

  return name === assistant.toLowerCase() ? said.slice(end + 1) : said;
}

/** What the reply's last closing line says; null when it has none. */
export function closingLineOf(reply: string, assistant: string): string | null {
  const lines = reply.split("\n");
  const at = lines.findLastIndex(isClosingLine);
  if (at === -1) return null;
  const marked = MARKED.exec(lines[at])?.groups?.said ?? "";
  const below = lines.slice(at + 1).find((line) => line.trim()) ?? "";
  const said = withoutEmphasis(withoutName(withoutEmphasis(marked), assistant));

  return said || withoutEmphasis(below) || null;
}
