/**
 * Which part of a session belongs to one use of a skill: from its load until
 * the next skill is loaded, the user starts a new topic, the session falls
 * silent, or a bounded number of messages has passed. Skills loaded with no
 * work between them were loaded for the same work and share it.
 */

import type { LoggedEvent } from "../bronze/events";
import type { SkillUse } from "../silver/skill-uses";
import { SAID_MAX, STRETCH_MAX } from "./skill-check-prompt";

const DAY_MS = 86_400_000;

/** A message and its reply at their longest: no more exchanges than this fit what the model is shown. */
const MOST_TURNS = Math.floor(STRETCH_MAX / (2 * SAID_MAX));

/**
 * How many messages a use is followed. Least: the reaction to the result and the
 * one to its repair. Unknown: half of the most, until the skill's own uses tell.
 */
export const TURN_BOUNDS = {
  min: 2,
  unknown: Math.floor(MOST_TURNS / 2),
  max: MOST_TURNS,
} as const;
/** The fewest uses of which nine in ten is a whole number. */
const KNOWN_USES = 10;
const COVERED_SHARE = 0.9;

type StretchEnd = "next-skill" | "new-topic" | "turns" | "silence";

interface PlacedEvent {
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
  /** Whether anything was done or answered in it: without work there is nothing to judge. */
  worked: boolean;
  /** The other skills loaded for the same work. */
  together: string[];
}

/** Which skill each loading event loaded, by the event's id. */
export type Loads = ReadonlyMap<string, string>;

const isTurn = (event: LoggedEvent) => event.type === "turn";

const startsTopic = (event: LoggedEvent) =>
  isTurn(event) && event.reaction === "new-topic";

const isWork = (event: LoggedEvent, loads: Loads) =>
  !isTurn(event) && !loads.has(event.id);

interface SoFar {
  skill: string;
  turns: number;
  worked: boolean;
}

function endAt(event: LoggedEvent, soFar: SoFar, loads: Loads): StretchEnd | null {
  const loaded = loads.get(event.id);
  if (loaded && (soFar.worked || loaded === soFar.skill)) return "next-skill";

  if (startsTopic(event)) return "new-topic";

  return isTurn(event) && soFar.turns === TURN_BOUNDS.max ? "turns" : null;
}

/** A session silent for a day is over, whether or not it said so: a closed one can be resumed. */
const fellSilent = (since: string, now: Date) =>
  now.getTime() - Date.parse(since) > DAY_MS;

/** The skills loaded right before or after this one, up to the next work or topic on each side. */
function loadedWith(
  use: SkillUse,
  session: readonly LoggedEvent[],
  loads: Loads
): string[] {
  const at = session.findIndex((event) => event.id === use.id);
  const divides = (event: LoggedEvent) => isWork(event, loads) || startsTopic(event);
  const before = session.slice(0, at);
  const after = session.slice(at + 1);
  const to = after.findIndex(divides);
  const near = [
    ...before.slice(before.findLastIndex(divides) + 1),
    ...after.slice(0, to === -1 ? after.length : to),
  ];
  const names = near.flatMap((event) => loads.get(event.id) ?? []);

  return [...new Set(names)].filter((name) => name !== use.skill);
}

/**
 * The use's stretch, or null while it may still grow. `session` is the main
 * conversation's events in time order; `loads` are the events that loaded a skill.
 */
export function stretchOf(
  use: SkillUse,
  session: readonly LoggedEvent[],
  loads: Loads,
  now: Date
): Stretch | null {
  const request = session.findLast((e) => isTurn(e) && e.ts <= use.ts) ?? null;
  const together = loadedWith(use, session, loads);
  const events: PlacedEvent[] = [];
  const soFar: SoFar = { skill: use.skill, turns: 0, worked: false };
  const closed = (ended: StretchEnd) => ({
    use,
    request,
    events,
    ended,
    worked: soFar.worked,
    together,
  });

  for (const event of session) {
    if (event.ts <= use.ts || event.id === use.id) continue;
    const ended = endAt(event, soFar, loads);
    if (ended) return closed(ended);

    if (isTurn(event)) soFar.turns += 1;
    soFar.worked ||= isWork(event, loads);
    events.push({ event, turn: soFar.turns });
  }

  const last = events.at(-1)?.event.ts ?? use.ts;

  return fellSilent(last, now) ? closed("silence") : null;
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
