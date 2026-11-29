const TICKET = "ISC-[0-9a-z]+";
const CLOSING_CLAUSE = new RegExp(
  String.raw`\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(${TICKET}(?:\s*(?:,|and|&)\s*${TICKET})*)`,
  "gi"
);

/** Tickets a PR closes the way GitHub reads "Closes #12"; "Refs" or a bare mention closes none. */
export function closedTicketRefs(text: string): string[] {
  const ids = Array.from(text.matchAll(CLOSING_CLAUSE), (clause) =>
    Array.from(clause[1].matchAll(/ISC-([0-9a-z]+)/gi), (ref) => ref[1].toLowerCase())
  ).flat();

  return [...new Set(ids)];
}
