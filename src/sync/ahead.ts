/**
 * Downloads run ahead of the work that uses them: fetches overlap, but each
 * result is taken in one at a time and in the order given, so what a sync
 * writes never depends on which download finished first.
 */

const AHEAD = 32;

/** Calls `take` for each item in order with its fetch already started; `take` awaits it, so a failed fetch fails there. */
export async function fetchAhead<T, R>(
  items: T[],
  fetch: (item: T) => Promise<R>,
  take: (item: T, fetched: Promise<R>) => Promise<void>,
  ahead: number = AHEAD
): Promise<void> {
  const start = (item: T) => {
    const fetched = fetch(item);
    fetched.catch(() => undefined);

    return { item, fetched };
  };
  const started = items.slice(0, ahead).map(start);

  for (const i of items.keys()) {
    const next = started.shift();
    if (!next) return;
    await take(next.item, next.fetched);
    started.push(...items.slice(i + ahead, i + ahead + 1).map(start));
  }
}

/** Lets at most `limit` calls run at once; the rest wait their turn in the order they came. */
export function atMost(limit: number): <R>(work: () => Promise<R>) => Promise<R> {
  const waiting: (() => void)[] = [];
  let free = limit;

  return async (work) => {
    if (free > 0) free--;
    else await new Promise<void>((resolve) => waiting.push(resolve));

    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}
