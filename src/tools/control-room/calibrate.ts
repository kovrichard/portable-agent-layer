/**
 * The Calibrate page's two calls: the next blind card of a deck, and the user's
 * label for it, recorded through the same function the CLI scores from.
 */

import {
  DECKS,
  type Deck,
  deckView,
  isDeck,
  isLabelWrite,
  recordLabel,
} from "../../opinions/calibration";

const DEFAULT_DECK: Deck = "correction-check";

function deckFrom(value: string | null): Deck | null {
  if (value === null) return DEFAULT_DECK;

  return isDeck(value) ? value : null;
}

export function calibrateRead(url: URL): Response {
  const deck = deckFrom(url.searchParams.get("deck"));
  if (!deck)
    return Response.json(
      { error: `deck must be one of ${DECKS.join(", ")}` },
      { status: 400 }
    );

  return Response.json(deckView(deck));
}

export async function calibrateWrite(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "expected a JSON body" }, { status: 400 });
  const { deck, item, answer } = body;

  if (!isDeck(deck))
    return Response.json(
      { error: `deck must be one of ${DECKS.join(", ")}` },
      { status: 400 }
    );

  if (typeof item !== "string" || !item)
    return Response.json({ error: "item is required" }, { status: 400 });

  if (!isLabelWrite(answer))
    return Response.json(
      { error: "answer must be correction, not, skip or undone" },
      { status: 400 }
    );
  recordLabel(deck, item, answer);

  return Response.json({ deck, item, answer });
}
