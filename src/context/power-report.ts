/**
 * What the levels above proactive would do, read from what already happened: how often
 * the agent asked for a power and what the user answered, and how far back the user's word
 * was each time it used one. Nothing acts on it; it says when a power has earned to open.
 */

import {
  type Answer,
  answerTo,
  namesPower,
  POWERS,
  type Power,
  powersAskedFor,
} from "../core/powers";
import { readTurns, type Turn } from "../opinions/adaptation-turns";
import { ROW_DAYS } from "../silver/model-call-rows";
import { type PowerUse, powerUsesSince } from "../silver/power-uses";
import { runActivitySince } from "../silver/run-activity";

const DAY_MS = 86_400_000;

export const POWER_BARS = { clearAnswers: 30, yes: 0.9 } as const;

interface Request {
  power: Power;
  ts: string;
  answer: Answer;
  message: string;
}

/** Where in the session the user last spoke of the power before it was used. */
type Spoken = "lastMessage" | "earlierMessage" | "never";

export interface PowerRow {
  power: Power;
  asked: number;
  yes: number;
  no: number;
  /** The user's words each time the answer was no, so the reason can be read. */
  refusals: { ts: string; message: string }[];
  used: Record<Spoken, number>;
  verdict: "too early" | "met" | "not met";
}

export interface PowerReport {
  askedDays: number;
  /** A command's session is known for fewer days than a question's answer. */
  usedDays: number;
  powers: PowerRow[];
}

const requestsIn = (turns: Turn[]): Request[] =>
  turns.flatMap(({ ts, message, replyEnd }) =>
    powersAskedFor(replyEnd).map((power) => ({
      power,
      ts,
      answer: answerTo(power, message),
      message,
    }))
  );

function verdictOf(yes: number, no: number): PowerRow["verdict"] {
  if (yes + no < POWER_BARS.clearAnswers) return "too early";

  return yes / (yes + no) >= POWER_BARS.yes ? "met" : "not met";
}

function speaksOf(power: Power, { message, replyEnd }: Turn): boolean {
  const agreed =
    powersAskedFor(replyEnd).includes(power) && answerTo(power, message) === "yes";

  return agreed || namesPower(power, message);
}

function spokenOf(power: Power, earlier: Turn[]): Spoken {
  const last = earlier.at(-1);
  if (last && speaksOf(power, last)) return "lastMessage";

  return earlier.some((turn) => speaksOf(power, turn)) ? "earlierMessage" : "never";
}

function usesOf(
  power: Power,
  uses: PowerUse[],
  sessionOf: Map<string, string>,
  turnsOf: Map<string, Turn[]>
): PowerRow["used"] {
  const used = { lastMessage: 0, earlierMessage: 0, never: 0 };

  for (const { id, ts, powers } of uses) {
    const session = sessionOf.get(id);
    if (!powers.includes(power) || session === undefined) continue;
    const earlier = (turnsOf.get(session) ?? []).filter((turn) => turn.ts <= ts);
    used[spokenOf(power, earlier)] += 1;
  }

  return used;
}

function answersIn(asked: Request[]) {
  const yes = asked.filter(({ answer }) => answer === "yes").length;
  const refusals = asked.filter(({ answer }) => answer === "no");

  return {
    asked: asked.length,
    yes,
    no: refusals.length,
    refusals: refusals.map(({ ts, message }) => ({ ts, message })),
    verdict: verdictOf(yes, refusals.length),
  };
}

export function powerReport(days: number, now: Date = new Date()): PowerReport {
  const usedDays = Math.min(days, ROW_DAYS);
  const usedSince = new Date(now.getTime() - usedDays * DAY_MS);
  const turns = readTurns(days, now);
  const requests = requestsIn(turns);
  const uses = powerUsesSince(usedSince);
  const sessionOf = new Map(
    runActivitySince(usedSince).map(({ id, session }) => [id, String(session)])
  );
  const turnsOf = Map.groupBy(turns, ({ session }) => session);

  return {
    askedDays: days,
    usedDays,
    powers: POWERS.filter((power) => power !== "decide").map((power) => ({
      power,
      ...answersIn(requests.filter((request) => request.power === power)),
      used: usesOf(power, uses, sessionOf, turnsOf),
    })),
  };
}
