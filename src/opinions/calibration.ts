/**
 * Calibration: the user labels blind, randomly drawn cases of a judgment, and
 * those labels are the ground truth its models are scored against. Every label
 * is a calibration_label event; a card never carries a model's answer.
 */

import { createHash } from "node:crypto";
import { appendEvent } from "../bronze/events";
import { calibrationLabelEvents } from "../silver/calibration-labels";
import { measuredTurns } from "../silver/turns";
import { type RequestedTurn, readTurns, turnKey, withRequests } from "./adaptation-turns";

export const DECKS = ["correction-check"] as const;
export type Deck = (typeof DECKS)[number];

const ANSWERS = ["correction", "not", "skip"] as const;
export type Answer = (typeof ANSWERS)[number];
export type LabelWrite = Answer | "undone";
export type Split = "test" | "validation";

const SEED = "calibrate-v1";
const DECK_DAYS = 400;
const EARLIER_MAX = 400;

export interface CalibrationCard {
  item: string;
  earlier: string;
  replyEnd: string;
  message: string;
  interrupted: boolean;
}

export interface DeckView {
  deck: Deck;
  card: CalibrationCard | null;
  labelled: number;
  skipped: number;
  remaining: number;
}

export interface DeckItem {
  key: string;
  turn: RequestedTurn;
  flagged: boolean;
  interrupted: boolean;
}

export function isDeck(value: unknown): value is Deck {
  return typeof value === "string" && (DECKS as readonly string[]).includes(value);
}

export function isLabelWrite(value: unknown): value is LabelWrite {
  return (
    value === "undone" ||
    (typeof value === "string" && (ANSWERS as readonly string[]).includes(value))
  );
}

const rank = (key: string) => createHash("sha256").update(`${SEED}:${key}`).digest("hex");

export function splitOf(key: string): Split {
  return Number.parseInt(rank(key).slice(-2), 16) % 3 === 0 ? "validation" : "test";
}

/** The production pipeline's verdict: labelled a correction, and the second check agreed. */
function pipelineFlagged(turn: RequestedTurn): boolean {
  const correction = turn.reaction === "corrected" || turn.reaction === "repeated";

  return correction && turn.confirmed === true;
}

const toSecond = (session: string, ts: string) => `${session} ${ts.slice(0, 19)}`;

/** Turns the user sent while the reply was still being written; their reply end is cut off. */
function interruptedTurns(): Set<string> {
  return new Set(
    measuredTurns()
      .filter((event) => event.interrupted === true && typeof event.session === "string")
      .map((event) => toSecond(event.session as string, event.ts))
  );
}

export function deckItems(now: Date = new Date()): DeckItem[] {
  const interrupted = interruptedTurns();

  return withRequests(readTurns(DECK_DAYS, now))
    .filter((turn) => turn.message.trim() !== "" && turn.replyEnd.trim() !== "")
    .map((turn) => ({
      key: turnKey(turn),
      turn,
      flagged: pipelineFlagged(turn),
      interrupted: interrupted.has(toSecond(turn.session, turn.ts)),
    }));
}

const byRank = (a: DeckItem, b: DeckItem) => (rank(a.key) < rank(b.key) ? -1 : 1);

/** Alternates flagged and unflagged turns, so a short session still labels both. */
function drawOrder(items: DeckItem[]): DeckItem[] {
  const flagged = items.filter((item) => item.flagged).sort(byRank);
  const unflagged = items.filter((item) => !item.flagged).sort(byRank);
  const order: DeckItem[] = [];

  for (let i = 0; i < Math.max(flagged.length, unflagged.length); i++) {
    if (flagged[i]) order.push(flagged[i]);

    if (unflagged[i]) order.push(unflagged[i]);
  }

  return order;
}

export function calibrationLabels(deck: Deck): Map<string, Answer> {
  const labels = new Map<string, Answer>();

  for (const event of calibrationLabelEvents()) {
    if (event.deck !== deck || typeof event.item !== "string") continue;

    if (event.answer === "undone") labels.delete(event.item);
    else if (isLabelWrite(event.answer)) labels.set(event.item, event.answer as Answer);
  }

  return labels;
}

function cardOf(item: DeckItem): CalibrationCard {
  return {
    item: item.key,
    earlier: item.turn.prompt.slice(0, EARLIER_MAX),
    replyEnd: item.turn.replyEnd,
    message: item.turn.message,
    interrupted: item.interrupted,
  };
}

export function deckView(deck: Deck, now: Date = new Date()): DeckView {
  const labels = calibrationLabels(deck);
  const items = deckItems(now);
  const next = drawOrder(items).find((item) => !labels.has(item.key));
  const skipped = [...labels.values()].filter((answer) => answer === "skip").length;

  return {
    deck,
    card: next ? cardOf(next) : null,
    labelled: labels.size - skipped,
    skipped,
    remaining: items.filter((item) => !labels.has(item.key)).length,
  };
}

export function recordLabel(deck: Deck, item: string, answer: LabelWrite): void {
  appendEvent("calibration_label", { deck, item, answer });
}
