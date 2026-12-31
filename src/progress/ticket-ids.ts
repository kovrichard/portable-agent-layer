/**
 * Ticket ids are long enough that two people's never meet, and shown like git
 * hashes: by their shortest start of four characters or more that no other
 * ticket in the project shares. An id given back may be such a start.
 */

const SHOWN_AT_LEAST = 4;

export type TicketLookup = { id: string } | { ambiguous: string[] } | { missing: true };

/** The ticket an id names: the id itself first, then the only one it is the start of. */
export function findTicketId(ids: readonly string[], given: string): TicketLookup {
  if (ids.includes(given)) return { id: given };

  if (given.length < SHOWN_AT_LEAST) return { missing: true };
  const starting = ids.filter((id) => id.startsWith(given));

  if (starting.length === 1) return { id: starting[0] };

  return starting.length > 1 ? { ambiguous: starting } : { missing: true };
}

function shortestStart(id: string, others: readonly string[]): string {
  for (let length = SHOWN_AT_LEAST; length < id.length; length++) {
    const start = id.slice(0, length);
    if (!others.some((other) => other.startsWith(start))) return start;
  }

  return id;
}

/** Each id with the start it is shown by. */
export function shortTicketIds(ids: readonly string[]): Map<string, string> {
  return new Map(
    ids.map((id) => [
      id,
      shortestStart(
        id,
        ids.filter((other) => other !== id)
      ),
    ])
  );
}
