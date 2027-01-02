/**
 * Which part of a session belongs to one use of a skill: from its load until
 * another skill is loaded, the user starts a new topic, the session falls
 * silent, or a bounded number of messages has passed.
 */

import type { LoggedEvent } from "../bronze/events";
import type { SkillUse } from "../silver/skill-uses";

const DAY_MS = 86_400_000;

/** How far a use is followed at all, and the bounds and start of the learned limit. */
export const TURN_BOUNDS = { min: 2, unknown: 6, max: 12 } as const;
const KNOWN_USES = 10;
const COVERED_SHARE = 0.9;

type StretchEnd = "next-skill" | "new-topic" | "turns" | "silence";

export interface PlacedEvent {
  event: LoggedEvent;
  /** How many messages the user had sent since the load. */
  turn: number;
}

export interface Stretch {
  use: SkillUse;
  /** The message that led to the load; the slash command itself when that was it. */
  request: LoggedEvent | null;
  events: PlacedEvent[];
  ended: StretchEnd;
}

const isTurn = (event: LoggedEvent) => event.type === "turn";

function endAt(
  event: LoggedEvent,
  turns: number,
  loads: ReadonlySet<string>
): StretchEnd | null {
  if (loads.has(event.id)) return "next-skill";

  if (!isTurn(event)) return null;

  if (event.reaction === "new-topic") return "new-topic";

  return turns === TURN_BOUNDS.max ? "turns" : null;
}

/** A session silent for a day is over, whether or not it said so: a closed one can be resumed. */
const fellSilent = (since: string, now: Date) =>
  now.getTime() - Date.parse(since) > DAY_MS;

/**
 * The use's stretch, or null while it may still grow. `session` is the main
 * conversation's events in time order; `loads` are the ids that loaded a skill.
 */
export function stretchOf(
  use: SkillUse,
  session: readonly LoggedEvent[],
  loads: ReadonlySet<string>,
  now: Date
): Stretch | null {
  const request = session.findLast((e) => isTurn(e) && e.ts <= use.ts) ?? null;
  const events: PlacedEvent[] = [];
  let turn = 0;

  for (const event of session) {
    if (event.ts <= use.ts || event.id === use.id) continue;
    const ended = endAt(event, turn, loads);
    if (ended) return { use, request, events, ended };

    if (isTurn(event)) turn += 1;
    events.push({ event, turn });
  }

  const last = events.at(-1)?.event.ts ?? use.ts;

  return fellSilent(last, now) ? { use, request, events, ended: "silence" } : null;
}

/**
 * How many messages after the load still belong to it: one more than nine in ten
 * earlier uses of the same skill needed until its last trace, so the reaction to
 * it counts. `lastSigns` are measured over the full follow-up, so a low limit can
 * rise again.
 */
export function turnLimit(lastSigns: readonly number[]): number {
  if (lastSigns.length < KNOWN_USES) return TURN_BOUNDS.unknown;
  const sorted = lastSigns.toSorted((a, b) => a - b);
  const covered = sorted[Math.ceil(sorted.length * COVERED_SHARE) - 1];

  return Math.min(TURN_BOUNDS.max, Math.max(TURN_BOUNDS.min, covered + 1));
}
